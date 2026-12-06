"use client";
import { CircleAlert } from "lucide-react";
import { MessagePage } from "@/components/Message";
export default function ErrorPage() {
    return (<MessagePage icon={CircleAlert} title="Sorry">
      Something went wrong. Go back and try again. If it keeps happening, tell the owner.
    </MessagePage>);
}
