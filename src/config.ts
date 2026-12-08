import { Pool } from "pg";
import nodemailer from "nodemailer";
import { betterAuth } from "better-auth";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export const config = {
  baseUrl: new URL(required("APP_BASE_URL")),
  secret: required("BETTER_AUTH_SECRET"),
  port: Number(process.env.PORT ?? 3000),
};
if (config.secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");

export const db = new Pool({ connectionString: required("DATABASE_URL") });
db.on("error", err => console.error("PostgreSQL connection error:", err.message));

const smtp = nodemailer.createTransport({
  host: required("SMTP_HOST"),
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: process.env.SMTP_SECURE === "true",
  requireTLS: process.env.SMTP_REQUIRE_TLS === "true",
  auth: process.env.SMTP_USER ? {
    user: process.env.SMTP_USER,
    pass: required("SMTP_PASSWORD"),
  } : undefined,
  connectionTimeout: 10_000,
  socketTimeout: 15_000,
  disableFileAccess: true,
  disableUrlAccess: true,
});

export async function sendMail(to: string, subject: string, message: string) {
  await smtp.sendMail({ from: required("MAIL_FROM"), to, subject, text: message });
}

export const auth = betterAuth({
  appName: "Haushaltsplan",
  baseURL: config.baseUrl.origin,
  secret: config.secret,
  database: db,
  advanced: { useSecureCookies: config.baseUrl.protocol === "https:" },
  emailAndPassword: {
    enabled: true,
    revokeSessionsOnPasswordReset: true,
    passwordResetTokenExpiresIn: 3600,
    sendResetPassword: async ({ user, url }) => {
      void sendMail(user.email, "Passwort zurücksetzen", `Hier kannst du dein Passwort zurücksetzen:\n${url}`)
        .catch(() => console.error("Password reset email could not be delivered"));
    },
  },
});
