"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { adminPageTitle } from "@/utils/adminMenu";

/** Põe o nome da página na aba do navegador ("Pedidos · Carcassonne"): com várias abas abertas, fica fácil achar a certa. */
export default function DocumentTitle() {
  const pathname = usePathname();
  useEffect(() => {
    document.title = adminPageTitle(pathname);
  }, [pathname]);
  return null;
}
