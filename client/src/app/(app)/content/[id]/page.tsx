import { Suspense } from "react";
import { Spinner } from "@/components/states";
import { ContentDetailView } from "./content-detail";

export default function ContentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Spinner />}>
      <ContentDetailView params={params} />
    </Suspense>
  );
}
