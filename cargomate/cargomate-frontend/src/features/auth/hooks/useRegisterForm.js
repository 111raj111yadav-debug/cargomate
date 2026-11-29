import { useMemo, useState } from "react";

function useRegisterForm(initialValues = { name: "", email: "", password: "", role: "customer" }) {
  const [values, setValues] = useState(initialValues);

  const setField = (name, value) => {
    setValues((current) => ({ ...current, [name]: value }));
  };

  const isValid = useMemo(
    () => values.name?.trim() && values.email?.trim() && values.password?.trim(),
    [values.name, values.email, values.password],
  );

  return { isValid: Boolean(isValid), setField, setValues, values };
}

export default useRegisterForm;
