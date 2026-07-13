import {
  Controller,
  Get,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Body,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { DocumentsService, type IncomingDocument } from "./documents.service";

type AuthRequest = { user: { userId: string; roles: string[] } };

@Controller("documents")
@UseGuards(JwtAuthGuard)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  upload(
    @Req() req: AuthRequest,
    @Body("scope") scope: string,
    @Body("category") category: string,
    @UploadedFile() file?: IncomingDocument,
  ) {
    return this.documents.upload(req.user.userId, scope, category, file);
  }

  @Get(":id")
  async download(@Req() req: AuthRequest, @Param("id") id: string, @Res({ passthrough: true }) response: Response) {
    const result = await this.documents.download(req.user.userId, req.user.roles, id);
    const safeName = result.document.originalName.replace(/[^\x20-\x7E]|[\r\n"]/g, "_");
    response.set({
      "Content-Type": result.document.mimeType,
      "Content-Disposition": 'attachment; filename="' + safeName + '"',
      "Content-Length": String(result.buffer.length),
      "Cache-Control": "private, no-store",
    });
    return new StreamableFile(result.buffer);
  }
}
