import * as React from "react";

type UseControllableStateParams<T> = {
  prop?: T | undefined;
  defaultProp?: T | undefined;
  onChange?: (state: T) => void;
};

export function useControllableState<T>({
  prop,
  defaultProp,
  onChange,
}: UseControllableStateParams<T>): [
  T | undefined,
  (value: React.SetStateAction<T | undefined>) => void
] {
  const [uncontrolledProp, setUncontrolledProp] = React.useState<T | undefined>(defaultProp);
  const isControlled = prop !== undefined;
  const value = isControlled ? prop : uncontrolledProp;
  const onChangeRef = React.useRef(onChange);

  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const setValue = React.useCallback(
    (next: React.SetStateAction<T | undefined>) => {
      if (isControlled) {
        const nextValue =
          typeof next === "function"
            ? (next as (prev: T | undefined) => T | undefined)(prop)
            : next;
        if (!Object.is(nextValue, prop)) {
          if (nextValue !== undefined) {
            onChangeRef.current?.(nextValue);
          }
        }
      } else {
        setUncontrolledProp((prev) => {
          const nextValue =
            typeof next === "function"
              ? (next as (prev: T | undefined) => T | undefined)(prev)
              : next;
          if (!Object.is(nextValue, prev)) {
            if (nextValue !== undefined) {
              onChangeRef.current?.(nextValue);
            }
          }
          return nextValue;
        });
      }
    },
    [isControlled, prop]
  );

  return [value, setValue];
}
