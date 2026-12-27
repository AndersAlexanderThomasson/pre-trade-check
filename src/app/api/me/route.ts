import { json, ownerKey, requireViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  return json({
    name: identity.name,
    simulated: identity.simulated,
    stage: identity.stage,
    owner: ownerKey(identity),
  });
}
