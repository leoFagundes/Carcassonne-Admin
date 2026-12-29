"use client";

import { Fragment, useState, type ComponentType, type ReactNode } from "react";
import { LuChevronDown, LuEllipsis } from "react-icons/lu";
import Tooltip from "@/components/Tooltip";
import ClientViewButton, { type ClientViewPage } from "@/components/clientViewButton";
import PageHelp from "@/app/(admin)/pageHelp";
import PopoverMenu from "@/components/popoverMenu";
import type { AreaId } from "@/help/types";

type IconType = ComponentType<{ size?: number; className?: string }>;

export type HeaderMenuOption = {
  label: string;
  description?: string;
  icon: IconType;
  onSelect: () => void;
};

/** Ação secundária: só ícone (no celular, entra no menu "⋯" com o nome escrito). */
export type HeaderAction = {
  key: string;
  label: string;
  icon: IconType;
  onClick?: () => void;
  /** Em vez de ação direta, abre uma lista curta (ex.: "Organizar e popups"). */
  options?: HeaderMenuOption[];
  /** Só no computador (ex.: impressão). */
  desktopOnly?: boolean;
};

/** Ação principal da página: com nome e destaque, sempre a primeira. */
export type HeaderPrimary = {
  label: string;
  /** Nome curto no celular (ex.: "Nova" para "Nova reserva"). */
  shortLabel?: string;
  icon: IconType;
  onClick?: () => void;
  options?: HeaderMenuOption[];
};

// Mesmo tamanho para todos os botões do cabeçalho (36px)
export const HEADER_ICON_BUTTON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-all";
const IDLE = "border-primary-gold/20 text-primary-gold/50 hover:border-primary-gold/50 hover:text-primary-gold";
const ACTIVE = "border-primary-gold/50 text-primary-gold";

/** Lista que abre junto de um botão, sempre dentro da tela (PopoverMenu). */
function Dropdown({
  trigger,
  label,
  children,
  align = "right",
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  label: string;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  return (
    <PopoverMenu
      open={open}
      onOpenChange={setOpen}
      label={label}
      width={256}
      placement={align === "right" ? "bottom-end" : "bottom-start"}
      anchor={trigger({ open, toggle: () => setOpen((value) => !value) })}
    >
      {children(() => setOpen(false))}
    </PopoverMenu>
  );
}

function MenuItem({
  icon: Icon,
  label,
  description,
  onSelect,
}: {
  icon: IconType;
  label: string;
  description?: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-primary-gold/80 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold"
    >
      <Icon size={15} className="mt-0.5 shrink-0 text-primary-gold/60" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && <span className="text-[11px] leading-snug text-primary-gold/45">{description}</span>}
      </span>
    </button>
  );
}

const optionItems = (options: HeaderMenuOption[], close: () => void) =>
  options.map((option) => (
    <MenuItem
      key={option.label}
      icon={option.icon}
      label={option.label}
      description={option.description}
      onSelect={() => {
        close();
        option.onSelect();
      }}
    />
  ));

function PrimaryButton({ primary }: { primary: HeaderPrimary }) {
  const Icon = primary.icon;
  const body = (open: boolean) => (
    <>
      <Icon size={16} className="shrink-0" />
      <span className="hidden sm:inline">{primary.label}</span>
      <span className="sm:hidden">{primary.shortLabel ?? primary.label}</span>
      {primary.options && (
        <LuChevronDown size={14} className={`shrink-0 opacity-70 transition-transform ${open ? "rotate-180" : ""}`} />
      )}
    </>
  );
  const className = (open: boolean) =>
    `flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium text-primary-gold transition-all ${
      open ? "border-primary-gold/80 bg-primary-gold/20" : "border-primary-gold/55 bg-primary-gold/10 hover:border-primary-gold/80 hover:bg-primary-gold/20"
    }`;

  if (!primary.options) {
    return (
      <button type="button" onClick={primary.onClick} className={className(false)}>
        {body(false)}
      </button>
    );
  }
  return (
    <Dropdown
      label={primary.label}
      align="left"
      trigger={({ open, toggle }) => (
        <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={toggle} className={className(open)}>
          {body(open)}
        </button>
      )}
    >
      {(close) => optionItems(primary.options!, close)}
    </Dropdown>
  );
}

function IconAction({ action }: { action: HeaderAction }) {
  const Icon = action.icon;
  if (!action.options) {
    return (
      <Tooltip direction="bottom" content={action.label}>
        <button type="button" aria-label={action.label} onClick={action.onClick} className={`${HEADER_ICON_BUTTON} ${IDLE}`}>
          <Icon size={16} />
        </button>
      </Tooltip>
    );
  }
  return (
    <Dropdown
      label={action.label}
      trigger={({ open, toggle }) => (
        <Tooltip direction="bottom" content={action.label} disabled={open}>
          <button
            type="button"
            aria-label={action.label}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={toggle}
            className={`${HEADER_ICON_BUTTON} ${open ? ACTIVE : IDLE}`}
          >
            <Icon size={16} />
          </button>
        </Tooltip>
      )}
    >
      {(close) => optionItems(action.options!, close)}
    </Dropdown>
  );
}

/**
 * Botões do cabeçalho das páginas do admin, sempre do mesmo tamanho e na
 * mesma ordem: ação principal (com nome) · ações secundárias (só ícone) ·
 * separador · Ver no site · Ajuda. No celular, com duas ou mais ações
 * secundárias, elas vão para um menu "⋯" com os nomes escritos (não há como
 * passar o mouse para ver o nome do ícone).
 */
export default function HeaderActions({
  primary,
  actions = [],
  site,
  siteWarning,
  confirmLeave,
  help,
}: {
  primary?: HeaderPrimary | false | null;
  /** Ações sem permissão: passe false/null que somem. */
  actions?: (HeaderAction | false | null | undefined)[];
  site?: ClientViewPage[];
  siteWarning?: string;
  confirmLeave?: () => Promise<boolean>;
  help: AreaId;
}) {
  const shown = actions.filter((a): a is HeaderAction => !!a);
  const mobile = shown.filter((a) => !a.desktopOnly);
  const collapse = mobile.length >= 2;
  const hasEnd = !!site?.length;

  return (
    // Quebra linha em tela estreita: nada passa da largura da tela
    <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
      {/* Ação principal e secundárias: também não se separam (vazio some) */}
      <div className="flex items-center gap-2 empty:hidden">
        {primary && <PrimaryButton primary={primary} />}

        {shown.length > 0 && (
          <>
            {/* Computador: um ícone por ação */}
            <div className={`items-center gap-2 ${collapse ? "hidden sm:flex" : "flex"}`}>
              {shown.map((action) => (
                <div key={action.key} className={action.desktopOnly ? "hidden sm:block" : undefined}>
                  <IconAction action={action} />
                </div>
              ))}
            </div>

            {/* Celular: as ações num menu, com os nomes */}
            {collapse && (
              <div className="sm:hidden">
                <Dropdown
                  label="Mais ações"
                  trigger={({ open, toggle }) => (
                    <button
                      type="button"
                      aria-label="Mais ações"
                      aria-haspopup="menu"
                      aria-expanded={open}
                      onClick={toggle}
                      className={`${HEADER_ICON_BUTTON} ${open ? ACTIVE : IDLE}`}
                    >
                      <LuEllipsis size={16} />
                    </button>
                  )}
                >
                  {(close) =>
                    mobile.map((action, index) =>
                      action.options ? (
                        <Fragment key={action.key}>
                          <span
                            className={`px-2.5 pt-1.5 text-[10px] uppercase tracking-[0.18em] text-primary-gold/45 ${
                              index > 0 ? "mt-1 border-t border-primary-gold/10 pt-2" : ""
                            }`}
                          >
                            {action.label}
                          </span>
                          {optionItems(action.options, close)}
                        </Fragment>
                      ) : (
                        <MenuItem
                          key={action.key}
                          icon={action.icon}
                          label={action.label}
                          onSelect={() => {
                            close();
                            action.onClick?.();
                          }}
                        />
                      ),
                    )
                  }
                </Dropdown>
              </div>
            )}
          </>
        )}
      </div>

      {/* Ver no site e Ajuda: grupo que não se separa (se faltar espaço, descem
          juntos). O separador só aparece no computador: no celular, ocuparia
          espaço e poderia ficar sozinho no começo da linha de baixo. */}
      <div className="flex items-center gap-2">
        {(primary || shown.length > 0) && (
          <span aria-hidden="true" className="mx-0.5 hidden h-5 w-px bg-primary-gold/20 sm:block" />
        )}
        {hasEnd && <ClientViewButton pages={site!} warning={siteWarning} confirmLeave={confirmLeave} />}
        <PageHelp area={help} />
      </div>
    </div>
  );
}
