# Private document storage

The backend stores KYC and asset documents in Supabase Storage when
SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET are
configured. Without them it uses local private storage for development.

## Provisioning

1. Create a Storage bucket named rwa-private-documents.
2. Keep the bucket **private**. Do not enable public access.
3. Copy the project URL and service-role key into backend/.env using
   backend/.env.example as the template.
4. Never place the service-role key in the frontend or in a variable prefixed
   with NEXT_PUBLIC_.
5. Run the Prisma migration and restart the API.

Downloads continue through GET /documents/:id. The API authenticates the
request and checks the exact document relationship before reading from
Supabase, so clients never receive the service-role key or a permanent object
URL.

## Authorization rules

- The uploader and platform owner can read a document.
- A KYC provider can read only documents captured in the KYC snapshot of a
  purchase task assigned to that provider.
- Public asset access is limited to ASSET_IMAGE, MARKETPLACE_DISCLOSURE, and
  PROSPECTUS categories on deployed assets.
- Custody agreements, deeds, and other private asset files stay private.

Existing rows with storageProvider=local continue to read from
backend/storage/documents. New uploads use Supabase when configured.
