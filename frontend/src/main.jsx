import { MotionConfig } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { FeedbackProvider } from "./components/feedback";
import { startTableLabels } from "./lib/tableLabels";
import "./styles.css";

if (localStorage.getItem("dastyor_big") === "1") document.documentElement.classList.add("big");
startTableLabels();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    {/* reducedMotion="user": если в системе выключены анимации — сайт тоже их убирает */}
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <FeedbackProvider>
          <App />
        </FeedbackProvider>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
