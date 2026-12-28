import { CustomerLedgerPage } from '@/components/operational-pages';

export default function CustomerDetailPage({ params }: { params: { id: string } }) {
  return <CustomerLedgerPage customerId={params.id} />;
}
