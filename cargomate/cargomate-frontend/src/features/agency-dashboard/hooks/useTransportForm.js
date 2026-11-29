import { useState } from "react";

function useTransportForm(initialValues = {}) {
  const [values, setValues] = useState(initialValues);
  const setField = (name, value) => setValues((current) => ({ ...current, [name]: value }));
  return { setField, setValues, values };
}

export default useTransportForm;
