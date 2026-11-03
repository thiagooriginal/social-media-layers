import { z } from "zod";

/**
 * Sanitiza strings removendo tags HTML perigosas, scripts e caracteres de controle.
 * Previne XSS em campos de texto livre.
 */
export function sanitizeInput(input: string | undefined | null): string {
  if (!input) return "";
  return input
    .replace(/[<>]/g, "") // Remove < e > para mitigar injeção de tags HTML
    .replace(/javascript:/gi, "") // Remove esquemas de URI maliciosos
    .trim();
}

/**
 * Schema estrito para Cadastro de Usuário (Zero Privilege Escalation)
 * Bloqueia expressamente qualquer autoatribuição de role 'admin'
 */
export const registerUserSchema = z.object({
  name: z
    .string()
    .min(2, "Nome deve ter no mínimo 2 caracteres.")
    .max(100, "Nome muito longo.")
    .transform(sanitizeInput),
  email: z
    .string()
    .email("E-mail com formato inválido.")
    .max(120, "E-mail muito longo.")
    .transform((e) => e.toLowerCase().trim()),
  whatsapp: z
    .string()
    .min(8, "Telefone muito curto.")
    .max(25, "Telefone muito longo.")
    .transform(sanitizeInput),
  cpf: z
    .string()
    .optional()
    .transform((cpf) => (cpf ? cpf.replace(/\D/g, "").slice(0, 11) : undefined)),
  password: z
    .string()
    .min(6, "Senha deve ter no mínimo 6 caracteres.")
    .max(128, "Senha muito longa.")
    .optional(),
  role: z
    .enum(["user", "partner"])
    .default("user")
    .catch("user"), // Qualquer valor diferente (como 'admin') vira obrigatoriamente 'user'
  businessName: z.string().max(120).optional().transform(sanitizeInput),
  venueCategory: z.enum(["baladas", "restaurantes", "moteis"]).optional(),
  neighborhood: z.string().max(80).optional().transform(sanitizeInput),
  phoneVerified: z.boolean().optional().default(false),
});

/**
 * Schema estrito para Entrada em Lista VIP
 */
export const vipLeadSchema = z.object({
  venueId: z.string().min(1, "ID do estabelecimento obrigatório.").max(100).transform(sanitizeInput),
  venueName: z.string().min(1, "Nome do estabelecimento obrigatório.").max(120).transform(sanitizeInput),
  userName: z
    .string()
    .min(2, "Informe seu nome completo.")
    .max(100, "Nome muito longo.")
    .transform(sanitizeInput),
  userWhatsapp: z
    .string()
    .min(8, "Informe um WhatsApp válido.")
    .max(25, "Telefone muito longo.")
    .transform(sanitizeInput),
  userRg: z.string().max(30).optional().transform(sanitizeInput),
  guestsCount: z.number().int().min(1, "Mínimo 1 pessoa.").max(50, "Máximo 50 pessoas por lista."),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato AAAA-MM-DD.").optional(),
});

/**
 * Schema estrito para Reserva de Mesas / Camarotes
 */
export const reservationSchema = z.object({
  venueId: z.string().min(1, "ID do estabelecimento obrigatório.").max(100).transform(sanitizeInput),
  venueName: z.string().min(1, "Nome do estabelecimento obrigatório.").max(120).transform(sanitizeInput),
  userName: z
    .string()
    .min(2, "Informe seu nome.")
    .max(100, "Nome muito longo.")
    .transform(sanitizeInput),
  userWhatsapp: z
    .string()
    .min(8, "Informe um WhatsApp válido.")
    .max(25, "Telefone muito longo.")
    .transform(sanitizeInput),
  reservationDate: z.string().min(4, "Data de reserva obrigatória.").max(30).transform(sanitizeInput),
  reservationTime: z.string().min(2, "Horário de reserva obrigatório.").max(20).transform(sanitizeInput),
  partySize: z.number().int().min(1, "Mínimo 1 pessoa.").max(100, "Máximo 100 pessoas."),
  hasKids: z.boolean().default(false),
  specialRequests: z.string().max(500, "Observação muito longa.").optional().transform(sanitizeInput),
});
