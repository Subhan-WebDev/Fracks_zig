import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "../prisma/prisma.service";

export type IncomingDocument = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly storageRoot = join(process.cwd(), "storage", "documents");
  private readonly allowedScopes = new Set(["KYC", "ASSET"]);
  private readonly allowedMimeTypes = new Set([
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
  ]);

  private readonly supabase?: SupabaseClient;
  private readonly bucket: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const url = this.config.get<string>("SUPABASE_URL") || process.env.SUPABASE_URL;
    const serviceKey = this.config.get<string>("SUPABASE_SERVICE_ROLE_KEY") || process.env.SUPABASE_SERVICE_ROLE_KEY;
    this.bucket = this.config.get<string>("SUPABASE_STORAGE_BUCKET") || process.env.SUPABASE_STORAGE_BUCKET || "rwa-private-documents";

    if (Boolean(url) !== Boolean(serviceKey)) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured together");
    }

    if (url && serviceKey) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
      } catch {
        throw new Error("SUPABASE_URL must be a valid project API URL");
      }
      if (
        parsedUrl.protocol !== "https:" ||
        !parsedUrl.hostname.endsWith(".supabase.co") ||
        parsedUrl.hostname.endsWith(".storage.supabase.co") ||
        !["", "/"].includes(parsedUrl.pathname)
      ) {
        throw new Error(
          "SUPABASE_URL must look like https://<project-ref>.supabase.co; do not use the S3 compatibility endpoint",
        );
      }

      this.supabase = createClient(parsedUrl.origin, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      this.logger.log("Private document storage configured with Supabase bucket " + this.bucket);
    } else {
      this.logger.warn("Supabase is not configured; documents will use local development storage");
    }
  }

  async upload(userId: string, scope: string, category: string, file?: IncomingDocument) {
    const normalizedScope = String(scope || "").toUpperCase();
    const normalizedCategory = String(category || "").trim().toUpperCase();
    if (!file) throw new ForbiddenException("Select a document to upload");
    if (!this.allowedScopes.has(normalizedScope)) throw new ForbiddenException("Unsupported document scope");
    if (!normalizedCategory) throw new ForbiddenException("Document category is required");
    if (!/^[A-Z0-9_]{1,64}$/.test(normalizedCategory)) {
      throw new BadRequestException("Document category must contain only letters, numbers, and underscores");
    }
    if (!this.allowedMimeTypes.has(file.mimetype)) {
      throw new ForbiddenException("Only PDF, JPEG, PNG, and WebP files are accepted");
    }
    if (file.size > 10 * 1024 * 1024) throw new ForbiddenException("Document exceeds the 10 MB limit");
    const detectedMime = this.detectMime(file.buffer);
    if (!detectedMime || detectedMime !== file.mimetype) {
      throw new BadRequestException("File contents do not match the declared PDF or image type");
    }

    await mkdir(this.storageRoot, { recursive: true });
    const safeExtension: Record<string, string> = {
      "application/pdf": ".pdf",
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
    };
    const storageKey = normalizedScope.toLowerCase() + "/" + userId + "/" + randomUUID() + safeExtension[detectedMime];
    const storageProvider = this.supabase ? "supabase" : "local";
    if (this.supabase) {
      const { error } = await this.supabase.storage.from(this.bucket).upload(storageKey, file.buffer, {
        contentType: detectedMime,
        upsert: false,
        cacheControl: "0",
      });
      if (error) throw new BadRequestException("Private document upload failed");
    } else {
      await mkdir(join(this.storageRoot, normalizedScope.toLowerCase(), userId), { recursive: true });
      await writeFile(join(this.storageRoot, storageKey), file.buffer, { flag: "wx" });
    }
    const saved = await this.prisma.platformDocument.create({
      data: {
        ownerUserId: userId,
        scope: normalizedScope,
        category: normalizedCategory,
        originalName: file.originalname.slice(0, 255),
        mimeType: file.mimetype,
        size: file.size,
        storageKey,
        storageProvider,
      },
    });
    return this.publicRecord(saved);
  }

  async download(userId: string, roles: string[], id: string) {
    const document = await this.prisma.platformDocument.findUnique({ where: { id } });
    if (!document) throw new NotFoundException("Document not found");
    const privileged = roles.includes("admin") || roles.includes("platform_owner");
    let authorized = document.ownerUserId === userId || privileged;

    if (!authorized && document.scope === "ASSET" && ["ASSET_IMAGE", "MARKETPLACE_DISCLOSURE", "PROSPECTUS"].includes(document.category)) {
      const deployed = await this.prisma.assetApplication.findMany({
        where: { status: "DEPLOYED" },
        select: { documentMetadata: true },
      });
      authorized = deployed.some((application) => {
        const metadata = application.documentMetadata as { documents?: Array<{ id?: string }> } | null;
        return metadata?.documents?.some((item) => item.id === document.id) === true;
      });
    }

    if (!authorized && roles.includes("kyc_provider")) {
      const provider = await this.prisma.user.findUnique({ where: { id: userId }, select: { walletAddress: true } });
      if (provider?.walletAddress) {
        const assigned = await this.prisma.claimReviewTask.findMany({
          where: {
            providerProfile: { walletAddress: provider.walletAddress },
            purchaseRequest: { investorUserId: document.ownerUserId },
          },
          select: { purchaseRequest: { select: { kycSnapshot: true } } },
        });
        authorized = assigned.some((task) => {
          const snapshot = task.purchaseRequest.kycSnapshot as {
            documentMetadata?: { documents?: Array<{ id?: string }> };
          } | null;
          return snapshot?.documentMetadata?.documents?.some((item) => item.id === document.id) === true;
        });
      }
    }

    if (!authorized) throw new ForbiddenException("You cannot access this document");
    let buffer: Buffer | null = null;
    if (document.storageProvider === "supabase") {
      if (!this.supabase) throw new NotFoundException("Supabase storage is not configured");
      const { data, error } = await this.supabase.storage.from(this.bucket).download(document.storageKey);
      if (!error && data) buffer = Buffer.from(await data.arrayBuffer());
    } else {
      buffer = await readFile(join(this.storageRoot, document.storageKey)).catch(() => null);
    }
    if (!buffer) throw new NotFoundException("Stored document file is missing");
    return { document, buffer };
  }

  private detectMime(buffer: Buffer) {
    if (buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
    if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
    return null;
  }

  private publicRecord(document: {
    id: string; scope: string; category: string; originalName: string;
    mimeType: string; size: number; createdAt: Date;
  }) {
    return {
      id: document.id,
      scope: document.scope,
      category: document.category,
      originalName: document.originalName,
      mimeType: document.mimeType,
      size: document.size,
      createdAt: document.createdAt,
      downloadPath: "/documents/" + document.id,
    };
  }
}
