import mongoose from "mongoose";
import childSchema, { yearGroups } from "../models/childModel";
import houseHoldSchema from "../models/houseHoldModel";

const HouseHold = mongoose.models.HouseHold || mongoose.model("HouseHold", houseHoldSchema);

const Child =
  mongoose.models.Child ||
  mongoose.model("Child", childSchema);

const formatLogRecord = (record: any) => ({
  ...record,
  signInTime: record?.signInTime
    ? new Date(record.signInTime).toLocaleString()
    : null,
  signOutTime: record?.signOutTime
    ? new Date(record.signOutTime).toLocaleString()
    : null,
});

export const childController = {
  // CREATE CHILD
  createChild: async (req: any, res: any) => {
    try {
      const {
        firstName,
        lastName,
        age,
        cell,
        signedIn,
        oneTime,
        records,
        ministry,
      } = req.body;

      if (!firstName || !lastName || !ministry) {
        return res.status(400).json({
          success: false,
          error: "Missing required fields",
        });
      }

      if (!["youth", "sundayschool"].includes(ministry)) {
        return res.status(400).json({
          success: false,
          error: "Invalid ministry",
        });
      }

      const newChild = new Child({
        firstName,
        lastName,
        age,
        cell,
        signedIn: signedIn ?? false,
        oneTime: oneTime ?? false,
        ministry,
        records: Array.isArray(records) ? records : [],
        lastSignedIn: null,
        lastSignedOut: null,
      });

      await newChild.save();

      res.status(201).json({
        success: true,
        child: newChild,
      });
    } catch (error) {
      console.error("Error creating child:", error);
      res.status(500).json({
        success: false,
        error: "Failed to create child",
      });
    }
  },

  // GET CHILDREN
  getChildren: async (req: any, res: any) => {
    try {
      const { ministry } = req.query;

      // Existing registrations have no archivedAt field. Statistics also needs past attendees.
      const includeArchived = req.user?.role === "admin" && req.query.includeArchived === "true";
      const filter: any = includeArchived ? {} : { archivedAt: null };
      if (ministry && ["youth", "sundayschool"].includes(ministry)) {
        filter.ministry = ministry;
      }

      const children = await Child.find(filter).populate("records").lean();

      const formattedChildren = children.map((child: any) => {
        if (Array.isArray(child.records)) {
          child.records = child.records.map(formatLogRecord);
        }
        return child;
      });

      res.status(200).json({
        success: true,
        children: formattedChildren,
      });
    } catch (error) {
      console.error("Error retrieving children:", error);
      res.status(500).json({
        success: false,
        error: "Failed to retrieve children",
      });
    }
  },

  // GET SINGLE CHILD
  getChildById: async (req: any, res: any) => {
    try {
      const { _id } = req.params;

      const child = await Child.findOne({ _id, archivedAt: null }).populate("records").lean();

      if (!child) {
        return res.status(404).json({
          success: false,
          error: "Child not found",
        });
      }

      const childObj: any = child;

      if (Array.isArray(childObj.records)) {
        childObj.records = childObj.records.map(formatLogRecord);
      }

      res.status(200).json({
        success: true,
        child: childObj,
      });
    } catch (error) {
      console.error("Error retrieving child:", error);
      res.status(500).json({
        success: false,
        error: "Failed to retrieve child",
      });
    }
  },

  // EDIT CHILD
  editChild: async (req: any, res: any) => {
    try {
      const { _id } = req.params;
      const ministry: string = req.params.ministry;
      if (!mongoose.isObjectIdOrHexString(_id) || (ministry !== "youth" && ministry !== "sundayschool")) {
        return res.status(400).json({ success: false, error: "Invalid child ID or ministry" });
      }

      const updates = req.body ?? {};
      const changes: Record<string, string | number | boolean> = {};
      for (const field of ["firstName", "lastName"]) {
        if (updates[field] === undefined) continue;
        if (typeof updates[field] !== "string" || !updates[field].trim()) {
          return res.status(400).json({ success: false, error: "First and last names are required." });
        }
        changes[field] = updates[field].trim();
      }
      if (updates.age !== undefined) {
        if (!Number.isSafeInteger(updates.age) || updates.age < 0) {
          return res.status(400).json({ success: false, error: "Age must be a non-negative whole number." });
        }
        changes.age = updates.age;
      }
      if (updates.cell !== undefined) {
        if (!yearGroups[ministry].includes(updates.cell)) {
          return res.status(400).json({ success: false, error: "Choose a year group for this ministry." });
        }
        changes.cell = updates.cell;
      }
      if (updates.oneTime !== undefined) {
        if (typeof updates.oneTime !== "boolean") {
          return res.status(400).json({ success: false, error: "Invalid one-time registration setting." });
        }
        changes.oneTime = updates.oneTime;
      }
      if (!Object.keys(changes).length) {
        return res.status(400).json({ success: false, error: "No child details to update." });
      }

      const updatedChild = await Child.findOneAndUpdate(
        { _id, ministry, archivedAt: null },
        { $set: changes },
        { new: true, runValidators: true }
      ).populate("records").lean();

      if (!updatedChild) {
        return res.status(404).json({
          success: false,
          error: "Child not found",
        });
      }

      const childObj: any = updatedChild;

      if (Array.isArray(childObj.records)) {
        childObj.records = childObj.records.map(formatLogRecord);
      }

      res.status(200).json({
        success: true,
        child: childObj,
      });
    } catch (error) {
      console.error("Error updating child:", error);
      res.status(500).json({
        success: false,
        error: "Failed to update child",
      });
    }
  },

  // DELETE CHILD
  deleteChild: async (req: any, res: any) => {
    try {
      const { _id, ministry } = req.params;
      if (!mongoose.isObjectIdOrHexString(_id) || !["youth", "sundayschool"].includes(ministry)) {
        return res.status(400).json({ success: false, error: "Invalid child ID or ministry" });
      }

      const result = await mongoose.connection.transaction(async (session) => {
        const child = await Child.findOne({ _id, ministry, archivedAt: null }).session(session);
        if (!child) return { status: 404, error: "Child not found" };
        if (child.signedIn) return { status: 409, error: "Sign this child out before removing them." };

        child.archivedAt = new Date();
        await child.save({ session });
        await HouseHold.updateMany(
          { children: _id, archivedAt: null },
          { $pull: { children: _id } },
          { session }
        );
      });
      if (result) return res.status(result.status).json({ success: false, error: result.error });
      return res.json({ success: true, _id });
    } catch (error) {
      console.error("Error deleting child:", error);
      res.status(500).json({
        success: false,
        error: "Failed to delete child",
      });
    }
  },
};

export default childController;
