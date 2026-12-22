import { motion } from "framer-motion";
import { Link } from "react-router-dom";

export default function Logo({ light, to = "/" }) {
  return (
    <Link className={`logo ${light ? "logo-light" : ""}`} to={to}>
      <motion.span className="logo-mark" whileHover={{ rotate: -8, scale: 1.06 }} transition={{ type: "spring", stiffness: 400, damping: 15 }}>
        <motion.svg viewBox="0 0 24 24" fill="currentColor"
          animate={{ scale: [1, 1.12, 1, 1.08, 1] }} transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 3.5 }}>
          <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.8 4.2 7.2C19.5 16.4 12 21 12 21z" />
        </motion.svg>
      </motion.span>
      Dastyor
    </Link>
  );
}
