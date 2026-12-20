-- As áreas da escala deixam de ser um enum fixo e passam a ser cadastradas pela administração.
ALTER TABLE "SectionSetting" ALTER COLUMN "section" TYPE TEXT USING "section"::TEXT;
ALTER TABLE "PersonSection" ALTER COLUMN "section" TYPE TEXT USING "section"::TEXT;
ALTER TABLE "Assignment" ALTER COLUMN "section" TYPE TEXT USING "section"::TEXT;
DROP TYPE "Section";

ALTER TABLE "SectionSetting"
  ADD COLUMN "label" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

-- Garante as três áreas atuais, mesmo onde a configuração de vagas nunca foi salva.
INSERT INTO "SectionSetting" ("section", "slots") VALUES ('SOM', 1), ('DATA_SHOW', 1), ('TRANSMISSAO', 1)
ON CONFLICT ("section") DO NOTHING;
UPDATE "SectionSetting" SET "label" = 'Som', "position" = 1 WHERE "section" = 'SOM';
UPDATE "SectionSetting" SET "label" = 'Data show', "position" = 2 WHERE "section" = 'DATA_SHOW';
UPDATE "SectionSetting" SET "label" = 'Transmissão', "position" = 3 WHERE "section" = 'TRANSMISSAO';
ALTER TABLE "SectionSetting" ALTER COLUMN "label" DROP DEFAULT;
ALTER TABLE "SectionSetting" ADD CONSTRAINT "SectionSetting_slots_range" CHECK ("slots" BETWEEN 0 AND 10);

ALTER TABLE "PersonSection" ADD CONSTRAINT "PersonSection_section_fkey"
  FOREIGN KEY ("section") REFERENCES "SectionSetting"("section") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_section_fkey"
  FOREIGN KEY ("section") REFERENCES "SectionSetting"("section") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Corrige a divergência antiga entre a migração e o schema.
UPDATE "Service" SET "lockedSlots" = ARRAY[]::TEXT[] WHERE "lockedSlots" IS NULL;
ALTER TABLE "Service" ALTER COLUMN "lockedSlots" SET NOT NULL;
