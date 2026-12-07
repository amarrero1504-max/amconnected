"use client";

import { useEffect, useId, useState } from "react";

function soportaEnmascaradoCss() {
  try {
    return typeof CSS !== "undefined" && CSS.supports("-webkit-text-security", "disc");
  } catch {
    return false;
  }
}

/** Campo PIN estilo POS 3B: máscara CSS + ojo, sin gestores de contraseña. */
export function InputPin({
  value,
  onChange,
  onKeyDown,
  placeholder = "PIN",
  disabled = false,
  autoFocus = false,
  className = "",
  name,
  allowReveal = true,
}: {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  name?: string;
  allowReveal?: boolean;
}) {
  const uid = useId();
  const [visible, setVisible] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [maskCss, setMaskCss] = useState(true);
  const fieldName = name || `pos-pin-${uid.replace(/:/g, "")}`;

  useEffect(() => {
    setMaskCss(soportaEnmascaradoCss());
  }, []);

  const puedeVer = allowReveal && visible;
  const inputType = puedeVer || maskCss ? "text" : "password";

  return (
    <div className="input-pin-wrap">
      <input
        type={inputType}
        name={fieldName}
        inputMode="numeric"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-lpignore="true"
        data-1p-ignore="true"
        data-bwignore="true"
        data-form-type="other"
        role="presentation"
        readOnly={!unlocked && !disabled}
        onFocus={() => setUnlocked(true)}
        className={`login-pin ${className}${!puedeVer && maskCss ? " input-pin-masked" : ""}`.trim()}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
      />
      {allowReveal ? (
        <button
          type="button"
          className="input-pin-toggle"
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          aria-label={visible ? "Ocultar PIN" : "Ver PIN"}
          title={visible ? "Ocultar PIN" : "Ver PIN"}
        >
          {visible ? "Ocultar" : "Ver"}
        </button>
      ) : null}
    </div>
  );
}
