import { requireUser } from "@/lib/auth";
import { signOut } from "@/app/login/actions";
import { NavLinks } from "@/components/NavLinks";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-brand-900 p-4 text-white md:sticky md:top-0 md:flex md:h-screen md:w-60 md:flex-col">
        <div className="mb-4 flex items-center gap-2 md:mb-8">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-600 font-bold">C</div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">Chloe Finance</div>
            <div className="text-[11px] text-brand-100">Workstation</div>
          </div>
        </div>
        <NavLinks />
        <div className="mt-4 border-t border-white/10 pt-4 text-xs text-brand-100 md:mt-auto">
          <div className="mb-2 truncate" title={user.email}>{user.email}</div>
          <form action={signOut}>
            <button className="cursor-pointer text-white underline-offset-2 hover:underline" type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
