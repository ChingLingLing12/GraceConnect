import mongoose from "mongoose";
import logController from "./controllers/logController";
import childController from "./controllers/childController";
import houseHoldController from "./controllers/houseHoldController";
import authRoutes from "./routes/authRoutes";
import { protect, requireAdmin } from "./middleware/authMiddleware";
import 'dotenv/config';
import cors from 'cors';
import express from "express";
export const app = express();
const port = process.env.PORT || 5000;

// CORS configuration
app.use(cors({
  origin: [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://www.graceconnect.au",
    "https://graceconnect.au"
  ],
  credentials: true
}));

app.options(/.*/, cors());
app.use(express.json());

// Routes
app.use("/api/auth", authRoutes);
app.post('/api/sundayschool', childController.createChild);
app.post('/api/youth', childController.createChild);
app.post('/api/youth/household', houseHoldController.createHouseHold);
app.post('/api/sundayschool/household', houseHoldController.createHouseHold);

app.use(protect); // everything below requires login

app.get('/api/log', logController.getLogs);
app.get('/api/youth/household', houseHoldController.getHouseHolds);
app.get('/api/sundayschool/household', houseHoldController.getHouseHolds);
app.post('/api/:ministry/household/:_id/children', requireAdmin, houseHoldController.addChild);
app.put('/api/household/:_id', requireAdmin, houseHoldController.editHouseHold);
app.delete('/api/household/:_id', requireAdmin, houseHoldController.deleteHouseHold);

app.post("/api/log/signin", logController.signIn);
app.put("/api/log/signout", logController.signOut);
app.put('/api/:ministry/:_id', requireAdmin, childController.editChild);
app.get('/api/youth', childController.getChildren);
app.get('/api/sundayschool', childController.getChildren);
app.delete('/api/:ministry/:_id', requireAdmin, childController.deleteChild);
app.get("/api/youth/:_id", childController.getChildById);
app.get("/api/sundayschool/:_id", childController.getChildById);

if (require.main === module) {
  mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/graceconnect').then(() => {
    app.listen(port, () => console.log(`Server listening at ${port}`));
  }).catch((error) => {
    console.error('MongoDB connection error:', error);
    process.exitCode = 1;
  });
}
