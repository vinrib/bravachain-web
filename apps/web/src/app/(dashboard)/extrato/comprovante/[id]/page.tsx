import { InboundReceipt } from "@/components/extrato/inbound-receipt";

export default async function ComprovanteRecebimentoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <InboundReceipt key={id} id={id} />;
}
