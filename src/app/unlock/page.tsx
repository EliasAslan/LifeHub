import { Suspense } from "react";
import { UnlockView } from "@/components/UnlockView";

export default function UnlockPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <UnlockView />
    </Suspense>
  );
}
