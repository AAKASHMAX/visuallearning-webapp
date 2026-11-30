import { redirect } from "next/navigation";

// Presentations are no longer offered as a demo; old links land on the demo page.
export default function PptDemoPage() {
  redirect("/demo");
}
