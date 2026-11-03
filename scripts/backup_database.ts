import { SQL } from "bun";
import * as fs from "fs";
import * as path from "path";

const password = process.env.DATABASE_PASSWORD;
if (!password) {
  console.error("ERRO: DATABASE_PASSWORD deve ser fornecido via variável de ambiente.");
  process.exit(1);
}
const projectRef = process.env.SUPABASE_PROJECT_ID || "oacupgyopcjnrjncjcra";

const connStr = `postgresql://postgres.${projectRef}:${encodeURIComponent(password)}@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;

async function backupDatabase() {
  const sql = new SQL(connStr);
  const backupDir = path.resolve(process.cwd(), "supabase", "backups");
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupFile = path.join(backupDir, `backup_pre_hardening_${timestamp}.json`);

  console.log(`Starting backup to ${backupFile}...`);

  const tables = ["venues", "events", "vip_list_leads", "reservations", "event_confirmations", "profiles"];
  const backupData = {
    timestamp: new Date().toISOString(),
    tables: {},
    policies: [],
    routines: []
  };

  for (const table of tables) {
    try {
      const rows = await sql`SELECT * FROM public.${sql(table)}`;
      backupData.tables[table] = rows;
      console.log(`- Backed up table ${table}: ${rows.length} rows`);
    } catch (e) {
      console.warn(`- Failed or empty table ${table}:`, e.message);
      backupData.tables[table] = [];
    }
  }

  const policies = await sql`
    SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public';
  `;
  backupData.policies = policies;

  const routines = await sql`
    SELECT routine_name, routine_type, routine_definition, security_type
    FROM information_schema.routines
    WHERE routine_schema = 'public';
  `;
  backupData.routines = routines;

  fs.writeFileSync(backupFile, JSON.stringify(backupData, null, 2));
  console.log(`Backup completed successfully! Size: ${(fs.statSync(backupFile).size / 1024).toFixed(2)} KB`);

  // Also create a rollback procedure document
  const rollbackFile = path.join(backupDir, `ROLLBACK_PROCEDURE.md`);
  const rollbackContent = `# PROCEDIMENTO DE RESTAURAÇÃO E ROLLBACK DO BANCO DE DADOS

Este procedimento foi gerado antes de qualquer alteração de hardening.
Arquivo de snapshot correspondente: \`${path.basename(backupFile)}\`

## 1. Verificação Prévia
- Verificar integridade do arquivo JSON de backup: ${backupFile}
- Confirmar acesso à instância PostgreSQL via pooler Supabase

## 2. Restauração de Políticas Originais (Rollback de RLS)
Caso seja necessário reverter para as políticas originais de desenvolvimento:
Execute o script gerado com as políticas salvas no arquivo de backup em \`backupData.policies\`.

## 3. Restauração de Funções RPC Originais
As definições exatas das rotinas \`get_admin_users\`, \`get_admin_leads\`, \`delete_admin_user\`, \`cleanup_test_users\`, \`handle_new_user\` e \`authenticate_user\` estão preservadas na íntegra no JSON de backup sob a chave \`routines\`.

## 4. Restauração de Dados
Nenhum dado é apagado durante a blindagem. Caso ocorra qualquer inconsistência:
Os registros de todas as tabelas (\`venues\`, \`profiles\`, \`vip_list_leads\`, \`reservations\`, \`events\`, \`event_confirmations\`) estão armazenados em \`backupData.tables\`.
`;
  fs.writeFileSync(rollbackFile, rollbackContent);
  console.log(`Rollback procedure written to ${rollbackFile}`);
}

backupDatabase().catch(console.error);
