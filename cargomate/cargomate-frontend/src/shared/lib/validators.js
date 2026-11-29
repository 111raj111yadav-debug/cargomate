export const isNonEmptyString = (value) => typeof value === "string" && value.trim().length > 0;
export const isPositiveNumber = (value) => Number(value) > 0;
