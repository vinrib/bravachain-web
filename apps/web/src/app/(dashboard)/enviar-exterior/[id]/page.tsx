import { Tracking } from "@/components/send-abroad/tracking";

export default async function EnvioExteriorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Tracking key={id} id={id} />;
}
