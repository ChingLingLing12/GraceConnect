import mongoose from "mongoose";
import type { Request, Response } from "express";
import houseHoldSchema from "../models/houseHoldModel";
import childSchema, { yearGroups } from "../models/childModel";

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

      if (!["youth", "sundayschool"].includes(ministry)) {
        return res.status(400).json({ success: false, error: "Valid ministry is required" });
      }

      if (![guardianFirstName, guardianLastName, email, phone].every(value => typeof value === "string" && value.trim())) {
        return res.status(400).json({
          success: false,
          error: "Primary guardian first name, last name, email, and phone are required",
        });
      }

      if (!Array.isArray(children) || !children.every(id => mongoose.isObjectIdOrHexString(id))) {
        return res.status(400).json({ success: false, error: "Invalid child IDs." });
      }

      // Registration creates the children first, then assigns them to a household.
      const childIds = [...new Set(children.map(id => id.toLowerCase()))];
      const identity = { guardianFirstName, guardianLastName, email, phone, ministry };
      const secondary = {
        secondaryGuardianFirstName: secondaryGuardianFirstName || "",
        secondaryGuardianLastName: secondaryGuardianLastName || "",
        secondaryGuardianPhone: secondaryGuardianPhone || "",
      };

      const result = await mongoose.connection.transaction(async (session) => {
        const existing = await HouseHold.findOne({ ...identity, archivedAt: null }).session(session);
        if (childIds.length) {
          const activeChildren = { _id: { $in: childIds }, ministry, archivedAt: null };
          const count = await Child.countDocuments(activeChildren).session(session);
          if (count !== childIds.length) {
            return { status: 400, error: "All children must be active in this ministry." };
          }

          const assigned = await HouseHold.exists({
            archivedAt: null,
            children: { $in: childIds },
            ...(existing && { _id: { $ne: existing._id } }),
          }).session(session);
          if (assigned) {
            return { status: 409, error: "A child already belongs to another household." };
          }

          // Concurrent registrations for the same child must conflict and recheck ownership.
          await Child.updateMany(activeChildren, { $inc: { __v: 1 } }, { session });
        }

        const household = existing ?? new HouseHold(identity);
        household.set(secondary);
        household.children.addToSet(...childIds);
        await household.save({ session });
        return {
          status: existing ? 200 : 201,
          message: existing ? "Household already exists, children updated" : "Household created successfully",
          household,
          _id: household._id,
        };
      });
      const { status, ...data } = result;
      return res.status(status).json({ success: status < 400, ...data });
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

  addChild: async (req: Request, res: Response) => {
    try {
      const { _id, ministry } = req.params;
      const { childId, firstName, lastName, age, cell } = req.body ?? {};
      if (!mongoose.isObjectIdOrHexString(_id) || (ministry !== "youth" && ministry !== "sundayschool")) {
        return res.status(400).json({ success: false, error: "Invalid household ID or ministry." });
      }

      if (childId !== undefined || req.body?._id !== undefined) {
        return res.status(400).json({ success: false, error: "Only new children can be added." });
      }
      if (typeof firstName !== "string" || !firstName.trim() || typeof lastName !== "string" || !lastName.trim()) {
        return res.status(400).json({ success: false, error: "Enter the child's first and last names." });
      }
      if (!Number.isSafeInteger(age) || age < 0) {
        return res.status(400).json({ success: false, error: "Age must be a non-negative whole number." });
      }
      if (!yearGroups[ministry].includes(cell)) {
        return res.status(400).json({ success: false, error: "Choose a year group for this ministry." });
      }

      const result = await mongoose.connection.transaction(async (session) => {
        const family = await HouseHold.findOne({ _id, ministry, archivedAt: null }).session(session);
        if (!family) return { status: 404, error: "Household not found." };

        const child = await new Child({
          firstName: firstName.trim(), lastName: lastName.trim(), age, cell,
          ministry, signedIn: false, oneTime: false,
        }).save({ session });

        family.children.addToSet(child._id);
        await family.save({ session });
        return {
          status: 201,
          child: { _id: child._id, firstName: child.firstName, lastName: child.lastName },
        };
      });
      const { status, ...data } = result;
      return res.status(status).json({ success: status < 400, ...data });
    } catch (error) {
      console.error("Error adding child to household:", error);
      return res.status(500).json({ success: false, error: "Failed to add the child to the household." });
    }
  },

  // ✅ EDIT
  editHouseHold: async (req: any, res: any) => {
    try {
      const { _id } = req.params;
      const updates = req.body ?? {};
      const { ministry } = updates;
      if (!mongoose.isObjectIdOrHexString(_id) || !["youth", "sundayschool"].includes(ministry)) {
        return res.status(400).json({ success: false, error: "Invalid household ID or ministry" });
      }

      const changes: Record<string, string> = {};
      const required = ["guardianFirstName", "guardianLastName", "email", "phone"];
      const optional = ["secondaryGuardianFirstName", "secondaryGuardianLastName", "secondaryGuardianPhone"];
      for (const field of [...required, ...optional]) {
        const value = updates[field];
        if (value === undefined) continue;
        if (typeof value !== "string" || (required.includes(field) && !value.trim())) {
          return res.status(400).json({ success: false, error: "Enter valid guardian details." });
        }
        changes[field] = value.trim();
      }
      if (changes.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(changes.email)) {
        return res.status(400).json({ success: false, error: "Enter a valid email address." });
      }
      if (!Object.keys(changes).length) {
        return res.status(400).json({ success: false, error: "No household details to update." });
      }

      const updatedHouseHold = await HouseHold.findOneAndUpdate(
        { _id, ministry, archivedAt: null },
        { $set: changes },
        { new: true, runValidators: true }
      );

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
