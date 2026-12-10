import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { createLocalStorageRepository } from "./storage/localStorageRepository";
import "./ui/styles.css";

// Swap this line for another HouseRepository (e.g. a server/SQLite one) later.
const repository = createLocalStorageRepository();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App repository={repository} />
  </StrictMode>,
);
