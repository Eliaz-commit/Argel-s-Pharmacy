import { ContactDirectory } from '@/components/ContactDirectory';import type { Search } from '@/lib/form';
export const metadata={title:'Customers'};
export default function CustomersPage({searchParams}:{searchParams:Search}){return <ContactDirectory kind="customer" searchParams={searchParams}/>;}
