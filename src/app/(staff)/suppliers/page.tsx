import { ContactDirectory } from '@/components/ContactDirectory';import type { Search } from '@/lib/form';
export const metadata={title:'Suppliers'};
export default function SuppliersPage({searchParams}:{searchParams:Search}){return <ContactDirectory kind="supplier" searchParams={searchParams}/>;}
