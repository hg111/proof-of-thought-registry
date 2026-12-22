export const isTractionUIEnabled = (): boolean => {
  return process.env.NEXT_PUBLIC_ENABLE_TRACTION_UI === "true";
};
