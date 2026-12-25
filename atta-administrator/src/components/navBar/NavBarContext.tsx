"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Ctx = {
  hidden: boolean;
  setHidden: (v: boolean) => void;
};

const NavBarContext = createContext<Ctx>({ hidden: false, setHidden: () => {} });

export function NavBarProvider({ children }: { children: ReactNode }) {
  const [hidden, setHiddenState] = useState(false);
  const setHidden = useCallback((v: boolean) => setHiddenState(v), []);
  return (
    <NavBarContext.Provider value={{ hidden, setHidden }}>
      {children}
    </NavBarContext.Provider>
  );
}

export function useNavBarVisibility() {
  return useContext(NavBarContext);
}
