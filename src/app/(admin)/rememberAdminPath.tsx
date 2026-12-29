"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { rememberAdminPath } from "@/utils/adminReturn";

/**
 * Guarda a página do admin aberta, com a aba (?tab=...): o botão "Admin" do
 * site leva de volta exatamente para ela.
 */
export default function RememberAdminPath() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    if (pathname) rememberAdminPath(search ? `${pathname}?${search}` : pathname);
  }, [pathname, search]);
  return null;
}
