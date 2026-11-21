"use client";

import { useState } from "react";
import { CaseList } from "@/components/case-list";
import { CreateCaseForm } from "@/components/create-case-form";

export default function CasesPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <div>
      <h2>Cases</h2>
      <CreateCaseForm onCreated={() => setRefreshKey((k) => k + 1)} />
      <CaseList refreshKey={refreshKey} />
    </div>
  );
}
