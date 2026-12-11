import { PageSkeleton } from "@/components/page-skeleton"

// Rendu dans le <main> du layout du back-office.
export default function AdminLoading() {
  return <PageSkeleton rows={6} />
}
