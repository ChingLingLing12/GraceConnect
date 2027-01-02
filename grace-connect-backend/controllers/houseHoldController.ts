import mongoose from "mongoose";
import houseHoldSchema from "../models/houseHoldModel";
import childSchema from "../models/childModel";

const Child = mongoose.models.Child || mongoose.model("Child", childSchema);
const HouseHold =
  mongoose.models.HouseHold ||
  mongoose.model("HouseHold", houseHoldSchema);

export const houseHoldController = {
  // ✅ CREATE
  createHouseHold: async (req: any, res: any) => {
    try {
      const {
        guardianFirstName,
        guardianLastName,
        email,
        phone,
        children = [],
        ministry,
        secondaryGuardianFirstName,
        secondaryGuardianLastName,
        secondaryGuardianPhone,
      } = req.body;

      if (!ministry) {
        return res.status(400).json({ success: false, error: "Ministry is required" });
      }

      if (!guardianFirstName || !guardianLastName || !email || !phone) {
        return res.status(400).json({
          success: false,
          error: "Primary guardian first name, last name, email, and phone are required",
        });
      }

      // Find existing household WITH SAME MINISTRY
      const existing = await HouseHold.findOne({
        archivedAt: null,
        guardianFirstName,
        guardianLastName,
        email,
        phone,
        ministry,
      });

      if (existing) {
        const updatedExisting = await HouseHold.findOneAndUpdate(
          { _id: existing._id, archivedAt: null },
          {
            $addToSet: { children: { $each: children } },
            $set: {
              secondaryGuardianFirstName: secondaryGuardianFirstName || "",
              secondaryGuardianLastName: secondaryGuardianLastName || "",
              secondaryGuardianPhone: secondaryGuardianPhone || "",
            },
          },
          { new: true }
        );

        if (!updatedExisting) {
          return res.status(409).json({ success: false, error: "Family changed during registration" });
        }

        return res.status(200).json({
          success: true,
          message: "Household already exists, children updated",
          household: updatedExisting,
          _id: existing._id,
        });
      }

      const newHouseHold = new HouseHold({
        guardianFirstName,
        guardianLastName,
        email,
        phone,
        ministry,
        children,
        secondaryGuardianFirstName: secondaryGuardianFirstName || "",
        secondaryGuardianLastName: secondaryGuardianLastName || "",
        secondaryGuardianPhone: secondaryGuardianPhone || "",
      });

      await newHouseHold.save();

      return res.status(201).json({
        success: true,
        message: "Household created successfully",
        household: newHouseHold,
        _id: newHouseHold._id,
      });
    } catch (error) {
      console.error("Error creating household:", error);
      return res.status(500).json({
        success: false,
        error: "Internal server error",
      });
    }
  },

  // ✅ GET (FILTER BY MINISTRY)
  getHouseHolds: async (req: any, res: any) => {
    try {
      const ministry = req.query.ministry;

      if (!ministry || !["youth", "sundayschool"].includes(ministry)) {
        return res.status(400).json({
          success: false,
          error: "Valid ministry is required",
        });
      }

      const houseHolds = await HouseHold.find({ ministry, archivedAt: null }).populate({
        path: "children",
        match: { ministry, archivedAt: null },
        select: "firstName lastName age cell signedIn ministry",
      });

      return res.status(200).json({
        success: true,
        households: houseHolds,
      });
    } catch (error) {
      console.error("Error fetching households:", error);
      return res.status(500).json({
        success: false,
        error: "Internal server error",
      });
    }
  },

  // ✅ EDIT
  editHouseHold: async (req: any, res: any) => {
    try {
      const { _id } = req.params;
      const {
        children,
        secondaryGuardianFirstName,
        secondaryGuardianLastName,
        secondaryGuardianPhone,
      } = req.body;

      const updateQuery: any = { $set: {} };
      for (const field of ["guardianFirstName", "guardianLastName", "email", "phone"]) {
        if (req.body[field] !== undefined) updateQuery.$set[field] = req.body[field];
      }

      if (secondaryGuardianFirstName !== undefined) {
        updateQuery.$set.secondaryGuardianFirstName = secondaryGuardianFirstName || "";
      }

      if (secondaryGuardianLastName !== undefined) {
        updateQuery.$set.secondaryGuardianLastName = secondaryGuardianLastName || "";
      }

      if (secondaryGuardianPhone !== undefined) {
        updateQuery.$set.secondaryGuardianPhone = secondaryGuardianPhone || "";
      }

      if (children && Array.isArray(children) && children.length > 0) {
        updateQuery.$addToSet = { children: { $each: children } };
      }

      const updatedHouseHold = await HouseHold.findOneAndUpdate({ _id, archivedAt: null }, updateQuery, {
        new: true,
      });

      if (!updatedHouseHold) {
        return res.status(404).json({
          success: false,
          error: "Household not found",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Household updated successfully",
        household: updatedHouseHold,
      });
    } catch (error) {
      console.error("Error updating household:", error);
      return res.status(500).json({
        success: false,
        error: "Internal server error",
      });
    }
  },

  // ✅ DELETE
  deleteHouseHold: async (req: any, res: any) => {
    try {
      const { _id } = req.params;

      const { ministry, childIds } = req.body ?? {};
      if (!mongoose.isObjectIdOrHexString(_id) || !["youth", "sundayschool"].includes(ministry) ||
          !Array.isArray(childIds) || !childIds.every((id) => mongoose.isObjectIdOrHexString(id))) {
        return res.status(400).json({ success: false, error: "Invalid family, ministry or child list" });
      }

      const result = await mongoose.connection.transaction(async (session) => {
        const family = await HouseHold.findOne({ _id, ministry, archivedAt: null }).session(session);
        if (!family) return { status: 404, error: "Family not found" };

        const shared = await HouseHold.distinct("children", {
          _id: { $ne: _id }, archivedAt: null, children: { $in: family.children },
        }).session(session);
        const children = await Child.find({
          _id: { $in: family.children, $nin: shared }, ministry, archivedAt: null,
        }).select("signedIn").session(session);

        // A registration or another administrator may have changed the family since confirmation.
        const ids = children.map((child) => String(child._id));
        if (ids.length !== childIds.length || ids.some((id) => !childIds.includes(id))) {
          return { status: 409, error: "Family members changed. Refresh the dashboard and review the family again." };
        }
        if (children.some((child) => child.signedIn)) {
          return { status: 409, error: "Sign out the children being removed first." };
        }

        const archivedAt = new Date();
        await Child.updateMany({ _id: { $in: ids } }, { $set: { archivedAt } }, { session });
        family.archivedAt = archivedAt;
        await family.save({ session });
      });
      if (result) return res.status(result.status).json({ success: false, error: result.error });
      return res.json({ success: true, _id });
    } catch (error) {
      console.error("Error deleting household:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to delete household",
      });
    }
  },
};

export default houseHoldController;
