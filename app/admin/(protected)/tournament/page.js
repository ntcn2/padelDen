import { getTournamentsAdmin } from "@/lib/repositories/tournament";
import TournamentsList from "@/components/admin/TournamentsList";

export default async function AdminTournamentsPage() {
  const tournaments = await getTournamentsAdmin();

  return <TournamentsList tournaments={tournaments} />;
}
