import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export const requireAdmin = (
  req: Request & { user?: jwt.JwtPayload },
  res: Response,
  next: NextFunction
) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ success: false, error: "Administrator access required" });
  }
  next();
};

export const protect = (
  req: Request & { user?: any },
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Not authorized" });
    }

    const token = authHeader.split(" ")[1];

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET as string
    );

    req.user = decoded;
    next();

  } catch (error) {
    return res.status(401).json({ error: "Invalid token" });
  }
};
