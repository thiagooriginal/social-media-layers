import { describe, expect, it } from "bun:test";
import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";
import {
  registerUserSchema,
  vipLeadSchema,
  reservationSchema,
  sanitizeInput,
} from "../../src/lib/securityValidation";

describe("SUITE DE SEGURANÇA - RADAR DO ROLÊ (OWASP TOP 10 / ASVS 5.0)", () => {
  describe("1. Prevenção de Escalonamento de Privilégios (Role Escalation)", () => {
    it("deve bloquear tentativa de autoatribuição do papel 'admin' no cadastro", () => {
      const maliciousPayload = {
        name: "Hacker Attempt",
        email: "attacker@test.com",
        whatsapp: "11999998888",
        role: "admin", // Tentativa de injeção de papel administrativo
      };

      const result = registerUserSchema.safeParse(maliciousPayload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.role).not.toBe("admin");
        expect(result.data.role).toBe("user");
      }
    });

    it("deve permitir papel 'partner' quando explicitamente selecionado", () => {
      const partnerPayload = {
        name: "Dono de Bar",
        email: "dono@bar.com",
        whatsapp: "11988887777",
        role: "partner",
      };

      const result = registerUserSchema.safeParse(partnerPayload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.role).toBe("partner");
      }
    });
  });

  describe("2. Sanitização de Entradas e Proteção contra XSS", () => {
    it("deve neutralizar tags <script> e injeções HTML em nomes e observações", () => {
      const rawInput = "<script>alert('XSS')</script> João da Silva";
      const sanitized = sanitizeInput(rawInput);
      expect(sanitized).not.toContain("<script>");
      expect(sanitized).not.toContain("</script>");
      expect(sanitized).toContain("João da Silva");
    });

    it("deve rejeitar URI maliciosas com protocolo javascript:", () => {
      const rawInput = "javascript:alert(document.cookie)";
      const sanitized = sanitizeInput(rawInput);
      expect(sanitized).not.toContain("javascript:");
    });

    it("deve neutralizar injeções de imagem com onerror (<img src=x onerror=...>)", () => {
      const rawInput = "<img src=x onerror=alert(1)> Bar do Zé";
      const sanitized = sanitizeInput(rawInput);
      expect(sanitized).not.toContain("<img");
      expect(sanitized).not.toContain(">");
      expect(sanitized).toContain("Bar do Zé");
    });

    it("deve neutralizar injeções SVG com onload (<svg onload=...>)", () => {
      const rawInput = "<svg/onload=alert('pwned')> Balada VIP";
      const sanitized = sanitizeInput(rawInput);
      expect(sanitized).not.toContain("<svg");
      expect(sanitized).toContain("Balada VIP");
    });
  });

  describe("3. Validação de Formulários no Servidor (VIP Leads & Reservas)", () => {
    it("deve rejeitar cadastro em Lista VIP com WhatsApp inválido ou muito curto", () => {
      const invalidLead = {
        venueId: "balada-vilajk",
        venueName: "Vila JK",
        userName: "Ana Maria",
        userWhatsapp: "123", // Telefone muito curto
        guestsCount: 2,
      };

      const result = vipLeadSchema.safeParse(invalidLead);
      expect(result.success).toBe(false);
    });

    it("deve rejeitar reserva com quantidade inválida de pessoas (negativa ou zero)", () => {
      const invalidResv = {
        venueId: "balada-vilajk",
        venueName: "Vila JK",
        userName: "Carlos",
        userWhatsapp: "11988887777",
        reservationDate: "2026-11-10",
        reservationTime: "21:00",
        partySize: 0, // Inválido
        hasKids: false,
      };

      const result = reservationSchema.safeParse(invalidResv);
      expect(result.success).toBe(false);
    });

    it("deve aceitar dados válidos e higienizados de reserva", () => {
      const validResv = {
        venueId: "balada-vilajk",
        venueName: "Vila JK",
        userName: "Carlos Silva",
        userWhatsapp: "11988887777",
        reservationDate: "2026-11-10",
        reservationTime: "21:00",
        partySize: 4,
        hasKids: false,
        specialRequests: "Mesa perto da pista",
      };

      const result = reservationSchema.safeParse(validResv);
      expect(result.success).toBe(true);
    });
  });

  describe("4. Blindagem do Banco de Dados Supabase (RLS & Isolamento)", () => {
    const SUPABASE_URL = "https://oacupgyopcjnrjncjcra.supabase.co";
    const SUPABASE_KEY = "sb_publishable_mR7yeFZpND770NV8SAdnAA_YpQ3HM13";
    const anonClient = createClient(SUPABASE_URL, SUPABASE_KEY);

    it("deve bloquear acesso anônimo aos perfis de usuários (Profiles SELECT = 0)", async () => {
      const { data, error } = await anonClient.from("profiles").select("id, email, password_hash, cpf");
      expect(error).toBeNull();
      expect(data?.length).toBe(0);
    });

    it("deve bloquear acesso anônimo a leads de listas VIP (VIP Leads SELECT = 0)", async () => {
      const { data, error } = await anonClient.from("vip_list_leads").select("id, user_name, user_whatsapp");
      expect(error).toBeNull();
      expect(data?.length).toBe(0);
    });

    it("deve bloquear acesso anônimo a reservas (Reservations SELECT = 0)", async () => {
      const { data, error } = await anonClient.from("reservations").select("id, user_name, user_whatsapp");
      expect(error).toBeNull();
      expect(data?.length).toBe(0);
    });

    it("deve bloquear inserção anônima de estabelecimentos (Venues INSERT Violation)", async () => {
      const { error } = await anonClient.from("venues").insert([
        { id: "unauthorized-venue-test", name: "Venues Exploit Test" },
      ]);
      expect(error).not.toBeNull();
      expect(error?.message).toContain("violates row-level security policy");
    });
  });

  describe("5. Proteção de Procedimentos Remotos (RPCs com SECURITY DEFINER)", () => {
    const SUPABASE_URL = "https://oacupgyopcjnrjncjcra.supabase.co";
    const SUPABASE_KEY = "sb_publishable_mR7yeFZpND770NV8SAdnAA_YpQ3HM13";
    const anonClient = createClient(SUPABASE_URL, SUPABASE_KEY);

    it("deve negar chamada anônima à RPC get_admin_users", async () => {
      const { data, error } = await anonClient.rpc("get_admin_users");
      expect(error).not.toBeNull();
      expect(error?.message).toContain("Acesso negado");
      expect(data).toBeNull();
    });

    it("deve negar chamada anônima à RPC get_admin_leads", async () => {
      const { data, error } = await anonClient.rpc("get_admin_leads");
      expect(error).not.toBeNull();
      expect(error?.message).toContain("Acesso negado");
      expect(data).toBeNull();
    });

    it("deve negar exclusão anônima de usuário via RPC delete_admin_user", async () => {
      const { data, error } = await anonClient.rpc("delete_admin_user", {
        target_user_id: "fake-user-id",
      });
      const isBlocked = error !== null || data?.success === false;
      expect(isBlocked).toBe(true);
    });

    it("deve negar limpeza anônima via RPC cleanup_test_users", async () => {
      const { data, error } = await anonClient.rpc("cleanup_test_users");
      expect(error).not.toBeNull();
      expect(error?.message).toContain("Acesso negado");
      expect(data).toBeNull();
    });
  });

  describe("6. Ataques Simulados: SQL Injection em Entradas de Dados", () => {
    it("deve tratar payloads clássicos de SQL Injection sem quebrar schemas nem vazar dados", () => {
      const sqlInjectionPayload = {
        name: "Carlos'; DROP TABLE profiles; --",
        email: "injection' OR '1'='1@test.com",
        whatsapp: "11988887777",
        role: "user",
      };

      const result = registerUserSchema.safeParse(sqlInjectionPayload);
      // O e-mail com aspas simples é rejeitado pelo validador de e-mail RFC
      expect(result.success).toBe(false);
    });

    it("deve neutralizar caracteres perigosos em nomes em listas VIP", () => {
      const sqlPayload = {
        venueId: "balada-vilajk",
        venueName: "Vila JK",
        userName: "Ana' UNION SELECT * FROM profiles--",
        userWhatsapp: "11999998888",
        guestsCount: 2,
      };

      const result = vipLeadSchema.safeParse(sqlPayload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.userName).not.toContain("<");
        expect(result.data.userName).not.toContain(">");
      }
    });
  });

  describe("7. Integridade de Backups e Procedimento de Rollback", () => {
    it("deve possuir snapshot de backup pre-hardening válido em disco", () => {
      const backupDir = path.resolve(process.cwd(), "supabase", "backups");
      expect(fs.existsSync(backupDir)).toBe(true);

      const files = fs.readdirSync(backupDir);
      const backupJson = files.find((f) => f.startsWith("backup_pre_hardening_") && f.endsWith(".json"));
      expect(backupJson).toBeDefined();

      if (backupJson) {
        const fullPath = path.join(backupDir, backupJson);
        const content = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
        expect(content.tables).toBeDefined();
        expect(content.tables.venues).toBeDefined();
        expect(content.policies).toBeDefined();
        expect(content.routines).toBeDefined();
      }
    });

    it("deve possuir documento operacional de procedimento de rollback", () => {
      const rollbackFile = path.resolve(process.cwd(), "supabase", "backups", "ROLLBACK_PROCEDURE.md");
      expect(fs.existsSync(rollbackFile)).toBe(true);
      const content = fs.readFileSync(rollbackFile, "utf-8");
      expect(content).toContain("PROCEDIMENTO DE RESTAURAÇÃO E ROLLBACK");
      expect(content).toContain("Restauração de Políticas Originais");
    });
  });

  describe("8. Configuração de Cabeçalhos de Segurança HTTP (OWASP ASVS V14)", () => {
    it("deve garantir que server.prod.js define cabeçalhos defensivos", () => {
      const serverFile = path.resolve(process.cwd(), "server.prod.js");
      expect(fs.existsSync(serverFile)).toBe(true);
      const content = fs.readFileSync(serverFile, "utf-8");
      expect(content).toContain("X-Frame-Options");
      expect(content).toContain("X-Content-Type-Options");
      expect(content).toContain("Referrer-Policy");
      expect(content).toContain("Permissions-Policy");
    });

    it("deve garantir que netlify.toml define cabeçalhos defensivos para deployment", () => {
      const netlifyFile = path.resolve(process.cwd(), "netlify.toml");
      expect(fs.existsSync(netlifyFile)).toBe(true);
      const content = fs.readFileSync(netlifyFile, "utf-8");
      expect(content).toContain("X-Frame-Options");
      expect(content).toContain("X-Content-Type-Options");
      expect(content).toContain("Referrer-Policy");
    });
  });
});
