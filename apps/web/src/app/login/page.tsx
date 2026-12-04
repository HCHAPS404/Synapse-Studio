import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Log in · SYNAPSE Studio",
  description: "Log in to SYNAPSE Studio, or continue without an account.",
};

export default function LoginPage() {
  return <LoginForm />;
}
