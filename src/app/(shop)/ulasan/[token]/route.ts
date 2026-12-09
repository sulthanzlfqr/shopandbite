import { normalizeInviteToken } from "@/lib/reviews";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const clean = normalizeInviteToken(token) ?? token.trim();
  return new Response(null, { status: 308, headers: { Location: `/u/${encodeURIComponent(clean)}`, "Cache-Control": "no-store" } });
}
