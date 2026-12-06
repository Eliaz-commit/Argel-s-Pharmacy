import { ShieldAlert } from "lucide-react";
import { MessagePage } from "@/components/Message";
export default function Forbidden() {
    return <MessagePage icon={ShieldAlert} title="Access restricted">You do not have permission to open this page. Ask the owner to update your access.</MessagePage>;
}
