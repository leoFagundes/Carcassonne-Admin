import React, { ReactNode } from "react";
import { FiSkipBack } from "react-icons/fi";
import { useBackToClose } from "./useBackToClose";

interface ModalProps {
  isOpen: boolean;
  onClose: VoidFunction;
  children: ReactNode;
  isFixed?: boolean;
  patternCloseButton?: boolean;
  backgroundTransparent?: boolean;
  zIndex?: number;
  noPadding?: boolean;
  /** O Esc também fecha (sem isso, só o "voltar" do celular e os botões). */
  esc?: boolean;
}

export default function Modal({
  children,
  isOpen,
  onClose,
  isFixed = false,
  patternCloseButton = true,
  backgroundTransparent = false,
  zIndex = 50,
  noPadding = false,
  esc = false,
}: ModalProps) {
  useBackToClose(isOpen, onClose, { esc });
  return (
    <>
      {isOpen && (
        <div
          style={{ zIndex: zIndex }}
          className={`flex justify-center items-center ${
            isFixed ? "fixed" : "absolute"
          } top-0 left-0 w-full h-full rounded backdrop-blur-[5px]`}
        >
          {noPadding ? (
            children
          ) : (
            <div
              className={`${
                backgroundTransparent
                  ? "bg-primary-black/50"
                  : "bg-primary-black"
              } w-full h-full rounded pt-12 px-6 pb-3 flex flex-col items-center`}
            >
              {patternCloseButton && (
                <span
                  onClick={onClose}
                  className="absolute flex items-center gap-1 cursor-pointer top-5 left-5 text-primary-gold z-50 p-1 bg-primary-black/50 backdrop-blur-[4px]"
                >
                  <FiSkipBack size={"18px"} />{" "}
                  <span className="font-semibold text-lg">Voltar</span>
                </span>
              )}
              {children}
            </div>
          )}
        </div>
      )}
    </>
  );
}
