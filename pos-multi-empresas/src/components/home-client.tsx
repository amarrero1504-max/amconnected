"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoginForm } from "@/components/login-form";
import { SetupTest } from "@/components/setup-test";

type Empresa = { slug: string; nombre: string };

export function HomeClient({
  empresas,
  demoHints,
  setupNeedsSecret,
  setupAvailable,
  setupReason,
}: {
  empresas: Empresa[];
  demoHints?: { norte?: string; sur?: string } | null;
  setupNeedsSecret: boolean;
  setupAvailable: boolean;
  setupReason?: string;
}) {
  const router = useRouter();
  const [list, setList] = useState<Empresa[]>(empresas);

  if (list.length === 0) {
    return (
      <SetupTest
        needsSecret={setupNeedsSecret}
        available={setupAvailable}
        unavailableReason={setupReason}
        onDone={() => {
          setList([
            { slug: "norte", nombre: "Abarrotes Norte" },
            { slug: "sur", nombre: "Mini Market Sur" },
          ]);
          router.refresh();
        }}
      />
    );
  }

  return <LoginForm empresas={list} demoHints={demoHints} />;
}
