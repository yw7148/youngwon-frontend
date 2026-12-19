import { NotFoundContent } from "@/components/not-found-content";
import { workshopUrl } from "@/lib/home-links";

export default function NotFound() {
  return <NotFoundContent workshop={workshopUrl()} />;
}
