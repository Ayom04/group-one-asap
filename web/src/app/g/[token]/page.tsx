import { VerifyForm } from "@/features/guest/components/VerifyForm";

export const metadata = { robots: { index: false } };

export default async function GuestEntry({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <div>
        <p className="text-sm text-muted">Welcome</p>
        <h1 className="text-4xl leading-tight">Request anything to your room</h1>
        <p className="mt-2 text-text">Enter the 4-digit PIN from your key card, or your last name.</p>
      </div>
      <VerifyForm token={token} />
    </main>
  );
}
