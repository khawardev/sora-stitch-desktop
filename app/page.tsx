import { redirect } from "next/navigation";

// The desktop app opens straight into the studio home.
export default function Home() {
  redirect("/dashboard");
}
