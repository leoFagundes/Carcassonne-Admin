"use client";

import React, { useEffect, useState } from "react";
import {
  LuPizza,
  LuBookOpenText,
  LuDollarSign,
  LuSquareStack,
  LuVegan,
  LuEye,
  LuEyeClosed,
  LuImage,
  LuSparkles,
} from "react-icons/lu";
import Checkbox from "./checkbox";
import Input from "./input";
import OptionsInput from "./optionsInput";
import { MenuItemType } from "@/types";
import InputImage from "./inputImage";
import { useAlert } from "@/contexts/alertProvider";
import FormCard from "./formCard";
import MenuItemRepository from "@/services/repositories/MenuItemRepository";
import { patternMenuItem } from "@/utils/patternValues";
import LoaderFullscreen from "./loaderFullscreen";
import {
  deleteImageFromFirebase,
  getPathFromFirebaseUrl,
  uploadImageToFirebase,
} from "@/services/repositories/FirebaseImageUtils";
import {
  createSideDishes,
  subscribeSideDishes,
} from "@/services/repositories/SideDishRepository";
import { normalizeItemSides, type SideDish } from "@/utils/sideDishes";
import { addonsFromObservations, addonsProblem, cleanAddons, fillFromRange, parseAddons, sanitizeMenuSale, suggestMenuSale, type MenuSale, type SaleAddon } from "@/pedidos/catalog";
import { loadPedidosConfig, loadSaleCatalog, saveItemAddons, saveItemSale } from "@/services/repositories/SaleCatalogRepository";
import type { AddonList } from "@/pedidos/config";
import MenuAddonsEditor from "./menuAddonsEditor";

interface MenuFormsType {
  currentItem: MenuItemType;
  setCurrentItem: React.Dispatch<React.SetStateAction<MenuItemType>>;
  formType: "edit" | "add";
  closeForms: VoidFunction;
  /** Abre o cadastro de acompanhamentos (por cima do formulário). */
  onManageSides?: VoidFunction;
}

export default function MenuForms({
  currentItem,
  setCurrentItem,
  formType,
  closeForms,
  onManageSides,
}: MenuFormsType) {
  const [loading, setLoading] = useState(false);
  const [fullscreenLoading, setFullscreenLoading] = useState(false);
  const [imageFile, setImageFile] = React.useState<File | null>(null);
  const [types, setTypes] = useState<string[]>([]);
  const [subtypes, setSubtypes] = useState<string[]>([]);
  const [localItem, setLocalItem] = useState<MenuItemType>(currentItem);
  const [observations, setObservations] = useState<string[]>([]);
  const [sideDishes, setSideDishes] = useState<string[]>([]);
  // Cadastro central (Cardápio → Organizar → Acompanhamentos): as opções vêm
  // dele; ao salvar, o nome fica com a grafia do cadastro e os novos entram nele
  const [sideCatalog, setSideCatalog] = useState<SideDish[] | null>(null);
  // Extras (dados de venda do item): editados aqui, gravados só eles
  const [savedSale] = useState(() => sanitizeMenuSale(currentItem.sale));
  const [addons, setAddons] = useState<SaleAddon[]>(() => savedSale?.addons ?? []);
  // Listas de opções dos extras (sem permissão de Pedidos: o campo não aparece)
  const [addonLists, setAddonLists] = useState<AddonList[]>([]);
  useEffect(() => {
    if (savedSale) loadPedidosConfig().then((c) => setAddonLists(c.addonLists ?? []), () => {});
  }, [savedSale]);
  const addonsIssue = addonsProblem(addons);
  const pricedObservations = parseAddons(localItem.observation).length;
  const moveObservations = () => {
    const r = addonsFromObservations(localItem.observation ?? [], addons);
    setLocalItem({ ...localItem, observation: r.observations });
    setAddons(r.addons);
    addAlert(r.moved === 1 ? "1 observação virou extra. Confira o preço e salve." : `${r.moved} observações viraram extras. Confira os preços e salve.`);
  };

  useEffect(
    () =>
      subscribeSideDishes(setSideCatalog, (e) => {
        console.warn("Acompanhamentos sem cadastro disponível:", e.message);
        setSideCatalog(null);
      }),
    [],
  );

  const { addAlert } = useAlert();

  useEffect(() => {
    setLocalItem(currentItem);
  }, [currentItem]);

  useEffect(() => {
    const fetchMenuItems = async () => {
      setFullscreenLoading(true);
      try {
        const fetchedItems = await MenuItemRepository.getAll();

        const menuTypes = Array.from(new Set(fetchedItems.map((b) => b.type)));
        const menuSubTypes = Array.from(
          new Set(
            fetchedItems
              .map((b) => b.subtype)
              .filter((subtype): subtype is string => subtype !== undefined),
          ),
        );
        const allObservations = Array.from(
          new Set(fetchedItems.flatMap((item) => item.observation ?? [])),
        );
        const allSideDishes = Array.from(
          new Set(fetchedItems.flatMap((item) => item.sideDish ?? [])),
        );

        setTypes(menuTypes);
        setSubtypes(menuSubTypes);
        setObservations(allObservations);
        setSideDishes(allSideDishes);
      } catch (error) {
        addAlert(`Erro ao carregar os itens existentes: ${error}`);
      } finally {
        setFullscreenLoading(false);
      }
    };

    fetchMenuItems();
  }, []);

  /**
   * Categoria com faixa de códigos (Pedidos → Cardápio de vendas): item novo,
   * ou que mudou de categoria, já sai com o próximo código livre da faixa.
   * Sem permissão para ler os Pedidos (ou sem internet): segue sem código.
   */
  const rangeSale = async (itemId: string | null): Promise<{ sale: MenuSale; note: string } | null> => {
    const category = localItem.type.trim();
    if (formType === "edit" && category === currentItem.type.trim()) return null;
    try {
      const range = (await loadPedidosConfig()).codeRanges[category];
      if (!range) return null;
      const { items, combos } = await loadSaleCatalog();
      const used = new Set<number>();
      for (const it of items) if (it.id !== itemId) for (const o of it.sale?.options ?? []) if (o.code !== null) used.add(o.code);
      for (const c of combos) if (c.sale?.code != null) used.add(c.sale.code);
      const base = savedSale ?? suggestMenuSale(localItem);
      const r = fillFromRange({ ...base, addons: cleanAddons(addons) }, range, used);
      const note = r.missing
        ? ` A faixa de ${category} (${range.start} a ${range.end}) está cheia: ficou sem código.`
        : r.given.length
          ? ` ${r.given.length === 1 ? "Código" : "Códigos"} ${r.given.join(", ")} (faixa de ${category}).`
          : "";
      return { sale: r.sale, note };
    } catch (e) {
      console.warn("Código da faixa não foi dado:", e);
      return null;
    }
  };

  const handleSaveItem = async () => {
    if (
      (localItem.name.trim() === "" ||
        localItem.description.trim() === "" ||
        localItem.value.trim() === "" ||
        localItem.type.trim() === "") &&
      localItem.name !== "???"
    ) {
      addAlert("Preencha todos os campos obrigatórios.");
      return;
    }
    if (savedSale && addonsIssue) {
      addAlert(addonsIssue);
      return;
    }

    setLoading(true);
    try {
      let imageUrl = localItem.image || "";

      if (imageFile) {
        const { url } = await uploadImageToFirebase(imageFile, "menu-items");
        imageUrl = url;
      }

      let sideDish = localItem.sideDish ?? [];
      if (sideCatalog) {
        const { names, fresh } = normalizeItemSides(sideDish, sideCatalog);
        sideDish = names;
        if (fresh.length) {
          const next = sideCatalog.reduce((m, x) => Math.max(m, x.order + 1), 0);
          // Sem conseguir cadastrar (regras antigas, sem internet): o item salva igual
          await createSideDishes(fresh, next).catch((e) =>
            console.warn("Acompanhamento novo não foi cadastrado:", e),
          );
        }
      }

      const itemToSave = {
        ...localItem,
        image: imageUrl,
        sideDish,
      };

      if (formType === "edit") {
        if (!localItem.id) throw new Error("ID inválido");

        const previousItem = currentItem;
        const newImageIsDifferent = imageUrl !== previousItem.image;

        if (
          newImageIsDifferent &&
          previousItem.image &&
          previousItem.image.trim() !== ""
        ) {
          const imagePathToDelete = getPathFromFirebaseUrl(previousItem.image);
          if (imagePathToDelete) {
            await deleteImageFromFirebase(imagePathToDelete);
          }
        }

        await MenuItemRepository.update(localItem.id, itemToSave);
        const moved = await rangeSale(localItem.id);
        const nextAddons = cleanAddons(addons);
        const addonsChanged = !!savedSale && JSON.stringify(nextAddons) !== JSON.stringify(savedSale.addons);
        let note = "";
        if (moved && (await saveItemSale(localItem.id, moved.sale).then(() => true, () => false))) {
          note = moved.note;
          setCurrentItem({ ...itemToSave, sale: moved.sale });
        } else {
          if (addonsChanged) await saveItemAddons(localItem.id, nextAddons);
          setCurrentItem(addonsChanged && savedSale ? { ...itemToSave, sale: { ...(currentItem.sale as object), addons: nextAddons } } : itemToSave);
        }
        addAlert(`Item "${localItem.name}" editado com sucesso!${note}`);
        closeForms();
      } else {
        // CREATE
        const newId = await MenuItemRepository.create(itemToSave);
        const fresh = typeof newId === "string" ? await rangeSale(newId) : null;
        const coded = fresh && typeof newId === "string" ? await saveItemSale(newId, fresh.sale).then(() => true, () => false) : false;
        addAlert(`Item "${localItem.name}" criado com sucesso!${coded && fresh ? fresh.note : ""}`);
        setCurrentItem(patternMenuItem);
        setImageFile(null);
        closeForms();
      }
    } catch (error) {
      console.error(error);
      addAlert(`Erro ao salvar o item: ${error}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!currentItem.id) {
      addAlert("ID inválido.");
      return;
    }

    setLoading(true);
    try {
      if (currentItem.image) {
        const imagePath = getPathFromFirebaseUrl(currentItem.image);
        if (imagePath) {
          await deleteImageFromFirebase(imagePath);
        }
      }

      await MenuItemRepository.delete(currentItem.id);
      addAlert(`Item "${currentItem.name}" deletado com sucesso!`);
      closeForms();
    } catch (error) {
      console.error(error);
      addAlert(`Erro ao deletar item: ${error}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <FormCard
      title={localItem.name || "Novo Item"}
      subtitle={
        formType === "edit" ? "Editar item do cardápio" : "Adicionar item ao cardápio"
      }
      icon={<LuPizza size={18} />}
      onClose={closeForms}
      maxWidth="sm:max-w-[620px]"
      onSubmit={handleSaveItem}
      submitLabel={formType === "edit" ? "Salvar alterações" : "Criar item"}
      onDelete={formType === "edit" ? handleDeleteItem : undefined}
      loading={loading}
    >
      {fullscreenLoading && <LoaderFullscreen />}
      <div className="flex flex-wrap justify-center py-2 text-primary-gold gap-6 w-full">
        <div className="flex flex-col gap-6">
          <Input
            label="Nome"
            placeholder="Nome"
            value={localItem.name}
            setValue={(e) =>
              setLocalItem({ ...localItem, name: e.target.value })
            }
            variant
            icon={<LuPizza size={"20px"} />}
            width="!w-[250px]"
          />
          <Input
            label="Descrição"
            placeholder="Descrição"
            value={localItem.description}
            setValue={(e) =>
              setLocalItem({
                ...localItem,
                description: e.target.value,
              })
            }
            variant
            multiline
            icon={<LuBookOpenText size={"20px"} />}
            width="!w-[250px]"
          />
          <Input
            label="Valor"
            placeholder="Valor"
            value={localItem.value}
            setValue={(e) =>
              setLocalItem({
                ...localItem,
                value: e.target.value,
              })
            }
            variant
            icon={<LuDollarSign size={"18px"} />}
            width="!w-[250px]"
          />
          <Input
            label="Tipo"
            placeholder="Tipo"
            value={localItem.type}
            setValue={(e) =>
              setLocalItem({ ...localItem, type: e.target.value })
            }
            variant
            icon={<LuSquareStack size={"18px"} />}
            width="!w-[250px]"
            options={types}
          />
          <Input
            label="SubTipo"
            placeholder="SubTipo"
            value={localItem.subtype || ""}
            setValue={(e) =>
              setLocalItem({ ...localItem, subtype: e.target.value })
            }
            variant
            icon={<LuSquareStack size={"18px"} />}
            width="!w-[250px]"
            options={subtypes}
          />
          <OptionsInput
            values={localItem.sideDish}
            setValues={(values) =>
              setLocalItem({ ...localItem, sideDish: values })
            }
            placeholder={sideCatalog && sideCatalog.length ? "Buscar no cadastro" : "Acompanhamento"}
            label="Acompanhamento"
            variant
            width="!w-[250px]"
            options={
              sideCatalog && sideCatalog.length
                ? sideCatalog.map((x) => x.name)
                : sideDishes
            }
            // Com o cadastro carregado: só nomes dele (grafia única, "em falta" funciona)
            onlyFromOptions={!!sideCatalog && sideCatalog.length > 0}
            manage={onManageSides ? { label: "Gerenciar acompanhamentos", onClick: onManageSides } : undefined}
          />
        </div>
        <div className="flex flex-col gap-6">
          <OptionsInput
            values={localItem.observation}
            setValues={(values) =>
              setLocalItem({ ...localItem, observation: values })
            }
            placeholder="Observações"
            label="Observações"
            variant
            width="!w-[250px]"
            options={observations}
          />
          <div className="relative">
            <Checkbox
              checked={localItem.isVisible}
              setChecked={() =>
                setLocalItem({
                  ...localItem,
                  isVisible: !localItem.isVisible,
                })
              }
              variant
              label={`${localItem.isVisible ? "Visível" : "Invisível"}`}
              icon={
                localItem.isVisible ? (
                  <LuEye size={"16px"} />
                ) : (
                  <LuEyeClosed size={"16px"} />
                )
              }
            />
          </div>
          <div className="relative">
            <Checkbox
              checked={localItem.isFocus}
              setChecked={() =>
                setLocalItem({
                  ...localItem,
                  isFocus: !localItem.isFocus,
                })
              }
              variant
              label={`Está em destaque: ${localItem.isFocus ? "Sim" : "Não"}`}
              icon={localItem.isFocus && <LuSparkles size={"16px"} />}
            />
          </div>
          <div className="relative">
            <Checkbox
              checked={localItem.isVegan}
              setChecked={() =>
                setLocalItem({
                  ...localItem,
                  isVegan: !localItem.isVegan,
                })
              }
              variant
              label={`Item ${localItem.isVegan ? "" : "não"} vegano`}
              icon={localItem.isVegan && <LuVegan size={"16px"} />}
            />
          </div>

          <div className="flex flex-col gap-1 border p-1 rounded shadow-card border-dashed border-primary-gold/20">
            <InputImage
              onChange={(file, previewUrl) => {
                if (file) {
                  setImageFile(file);
                  setLocalItem({
                    ...localItem,
                    image: previewUrl ?? "",
                  });
                }
              }}
              onCloseImage={() => {
                setImageFile(null);
                setLocalItem({
                  ...localItem,
                  image: "",
                });
              }}
              width="!w-[250px]"
              previewUrl={localItem.image}
            />

            {!imageFile && (
              <>
                <span className="w-full text-center text-primary-gold/80 italic">
                  ou
                </span>

                <Input
                  label="Link da imagem"
                  placeholder="URL da imagem"
                  value={localItem.image ?? ""}
                  setValue={(e) =>
                    setLocalItem({ ...localItem, image: e.target.value })
                  }
                  variant
                  icon={<LuImage size={"18px"} />}
                  width="!w-[250px]"
                />
              </>
            )}
          </div>
        </div>
        <MenuAddonsEditor
          addons={addons}
          setAddons={setAddons}
          hasSale={!!savedSale}
          pricedObservations={pricedObservations}
          onMoveObservations={moveObservations}
          problem={addonsIssue}
          lists={addonLists}
        />
      </div>
    </FormCard>
  );
}
