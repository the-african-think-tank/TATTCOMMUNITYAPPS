"use client";

import { useEffect } from "react";
import { captureSourceFromLocation } from "@/lib/source-attribution";

export function SourceCapture() {
  useEffect(() => {
    captureSourceFromLocation();
  }, []);

  return null;
}
