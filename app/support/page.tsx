import type { Metadata } from "next";
import LegalShell from "../legal-shell";
import { getSupportEmail } from "@/lib/support";
import SupportChat from "./support-chat";

export const metadata: Metadata = {
  title: "Support | EasyMath Ai",
  description: "How to get help with EasyMath Ai.",
};

export default function SupportPage() {
  const supportEmail = getSupportEmail();

  return (
    <LegalShell title="Support" updated="7 December 2026">
      <SupportChat supportEmail={supportEmail} />
      <p>
        EasyMath Ai is an educational math tutor. Use this page if you need
        help with the product.
      </p>

      <h2>Before you write</h2>
      <ul>
        <li>Try the question again, or use a clearer photo.</li>
        <li>Practice Mode does not use the daily solver limit.</li>
        <li>Guest progress stays in this browser unless you log in.</li>
      </ul>

      <h2>Contact</h2>
      <p>
        Email{" "}
        <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
        . Please include what you were trying to do and whether you were signed
        in.
      </p>

      <h2>Accounts</h2>
      <p>
        If you already have an EasyMath account, open Account on the website to
        see your email or sign out. To permanently delete your account and
        saved cloud progress, use the Android app (Account, then Delete
        account, then type DELETE to confirm), or follow the steps on the{" "}
        <a href="/delete-account">Delete account</a> page or email{" "}
        <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
      </p>
    </LegalShell>
  );
}
