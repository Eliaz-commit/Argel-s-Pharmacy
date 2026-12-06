import { SearchX } from "lucide-react";
import { MessagePage } from "@/components/Message";
export default function NotFound() {
    return <MessagePage icon={SearchX} title="Sorry">That page does not exist.</MessagePage>;
}
