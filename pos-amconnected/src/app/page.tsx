import { redirect } from "next/navigation";

/** La UI del POS vive en /app/ (build Vite). */
export default function Home() {
  redirect("/app/");
}
