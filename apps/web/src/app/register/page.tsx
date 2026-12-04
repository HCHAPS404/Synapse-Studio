import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata: Metadata = { title: "Create an account · SYNAPSE Studio" };

export default function RegisterPage() {
  return <RegisterForm />;
}
