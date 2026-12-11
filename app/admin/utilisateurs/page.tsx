import { Card } from "@/components/ui/card"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
import { getAdminPageUser } from "@/lib/authz"
import { PAGE_SIZE, adminCountUsers, adminGetUsers } from "@/lib/admin-queries"
import { Pagination, parsePage } from "@/components/pagination"
import { UserRoleSelect } from "@/components/user-role-select"
import { Users } from "lucide-react"
import { formatDate } from "@/lib/format"

export const dynamic = "force-dynamic"

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const currentUser = await getAdminPageUser("/admin/utilisateurs")
  const page = parsePage((await searchParams).page)

  const [users, total] = await Promise.all([
    adminGetUsers({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    adminCountUsers(),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-bold tracking-tight">Utilisateurs & Rôles</h2>
        <p className="text-muted-foreground">
          Gérez les privilèges d&apos;accès et les rôles de l&apos;ensemble des utilisateurs de la plateforme.
        </p>
      </div>

      <Card className="overflow-hidden">
        {users.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
            <Users className="h-12 w-12 mb-3 text-muted-foreground/40" />
            <p className="text-base font-medium">Aucun utilisateur trouvé</p>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="pl-6 font-semibold text-foreground">Nom complet</TableHead>
                <TableHead className="font-semibold text-foreground">Adresse e-mail</TableHead>
                <TableHead className="font-semibold text-foreground">Inscrit le</TableHead>
                <TableHead className="font-semibold text-foreground">Rôle actuel</TableHead>
                <TableHead className="font-semibold text-foreground">2FA</TableHead>
                <TableHead className="pr-6 text-right font-semibold text-foreground">Modifier le rôle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id} className="hover:bg-muted/40">
                  <TableCell className="pl-6">
                    <span className="font-medium text-foreground">{u.name}</span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {u.email}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(u.createdAt)}
                  </TableCell>
                  <TableCell>
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-muted px-2 py-0.5 rounded">
                      {u.role}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs">
                    {u.twoFactorEnabled ? (
                      <span className="text-success font-semibold">Activée</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="pr-6 text-right">
                    <div className="flex justify-end">
                      <UserRoleSelect
                        userId={u.id}
                        currentRole={u.role}
                        currentUserId={currentUser.id}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/admin/utilisateurs" />
    </div>
  )
}
