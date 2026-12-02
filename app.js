const express = require("express");
const cors = require("cors");
const Joi = require("joi");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const app = express();

const PORT = process.env.PORT || 3001;

//lets the react site (on a different domain) request data from this server
app.use(cors());

//serves index.html, styles.css and the images folder
app.use(express.static("public"));
app.use(express.json());

//uploaded app icons are saved into public/images with a unique name
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "./public/images/");
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname).toLowerCase());
  },
});

//only small image files are accepted so nothing huge ends up on the site
const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("The icon must be an image file."));
    }
  },
});

//categories a new app can be added to, and the card color each one uses
const categoryColors = {
  Budgeting: "",
  Savings: "purple",
  Investing: "gold",
  Credit: "",
  Transfers: "gold",
  Transportation: "red",
};

//connect to MongoDB Atlas (the connection string is kept in .env locally and in Render's environment settings)
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("Connected to mongodb...");
    seedApps();
  })
  .catch((err) => console.error("could not connect to mongodb...", err));

//schema for a finance app - img_name is the picture saved for each app
const appSchema = new mongoose.Schema({
  name: { type: String, required: true },
  category: { type: String, required: true },
  price: { type: String, required: true },
  description: { type: String, required: true },
  color: { type: String, default: "" },
  img_name: { type: String, default: "images/default.svg" },
  website: { type: String, default: "" },
});

//model used to read and save apps in the "apps" collection
const FinanceApp = mongoose.model("App", appSchema);

//starting apps that are added the first time the database is empty
const starterApps = [
  {
    name: "Mint",
    category: "Budgeting",
    price: "FREE",
    description: "Free all-in-one budgeting, spending tracking, and bill reminders. Syncs with your bank automatically.",
    color: "",
    img_name: "images/mint.svg",
    website: "https://mint.intuit.com",
  },
  {
    name: "YNAB",
    category: "Budgeting",
    price: "PAID",
    description: "\"You Need A Budget\" — proactive budgeting app with a great student discount. Highly reviewed.",
    color: "",
    img_name: "images/ynab.svg",
    website: "https://www.ynab.com",
  },
  {
    name: "Acorns",
    category: "Investing",
    price: "PAID",
    description: "Round up purchases and invest the spare change automatically. Great way to start investing with $0.",
    color: "gold",
    img_name: "images/acorns.svg",
    website: "https://www.acorns.com",
  },
  {
    name: "Ally Bank",
    category: "Savings",
    price: "FREE",
    description: "High-yield savings account with 4–5% APY. No minimums, no fees. Keep your emergency fund here.",
    color: "purple",
    img_name: "images/ally.svg",
    website: "https://www.ally.com",
  },
  {
    name: "Credit Karma",
    category: "Credit",
    price: "FREE",
    description: "Free credit score monitoring, alerts, and personalized tips. Check your score without hurting it.",
    color: "",
    img_name: "images/creditkarma.svg",
    website: "https://www.creditkarma.com",
  },
  {
    name: "Venmo / Cash App",
    category: "Transfers",
    price: "FREE",
    description: "Split bills, pay rent, and transfer money instantly. Use for splitting costs with roommates.",
    color: "gold",
    img_name: "images/venmo.svg",
    website: "https://venmo.com",
  },
  {
    name: "GasBuddy",
    category: "Transportation",
    price: "FREE",
    description: "Find the cheapest gas stations near you. Can save $0.20–0.50 per gallon.",
    color: "red",
    img_name: "images/gasbuddy.svg",
    website: "https://www.gasbuddy.com",
  },
  {
    name: "Goodbudget",
    category: "Budgeting",
    price: "FREE",
    description: "Digital envelope budgeting — allocate money to categories at the start of the month.",
    color: "",
    img_name: "images/goodbudget.svg",
    website: "https://goodbudget.com",
  },
];

const seedApps = async () => {
  if ((await FinanceApp.countDocuments()) === 0) {
    await FinanceApp.insertMany(starterApps);
    console.log("Added the starter apps to the database");
  }
};

app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});

//get request that sends the list of apps from the database to the client
app.get("/api/apps", async (req, res) => {
  try {
    const apps = await FinanceApp.find();
    res.json(apps);
  } catch (err) {
    res.status(500).send({ success: false, message: "Could not load the apps." });
  }
});

//checks an app before it is added or edited (the react form uses the same rules)
const validateApp = (newApp) => {
  const schema = Joi.object({
    name: Joi.string().trim().min(2).max(40).required(),
    category: Joi.string().valid(...Object.keys(categoryColors)).required(),
    price: Joi.string().valid("FREE", "PAID").required(),
    description: Joi.string().trim().min(10).max(200).required(),
    website: Joi.string().trim().uri({ scheme: ["http", "https"] }).allow(""),
  });

  return schema.validate(newApp);
};

//sends back a readable message when an uploaded icon is rejected
const uploadErrorMessage = (uploadError) =>
  uploadError.code === "LIMIT_FILE_SIZE" ? "The icon must be smaller than 2MB." : uploadError.message;

//deletes an icon that was uploaded through the form (the starting icons are never removed)
const removeUploadedIcon = (imgName) => {
  const fileName = path.basename(imgName);
  if (/^\d+\./.test(fileName)) {
    fs.unlink(path.join(__dirname, "public", "images", fileName), () => {});
  }
};

//post request that saves a new app to the database
app.post("/api/apps", (req, res) => {
  upload.single("img")(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).send({ success: false, message: uploadErrorMessage(uploadError) });
    }

    const result = validateApp(req.body);

    if (result.error) {
      //remove the uploaded icon since the app was not added
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).send({ success: false, message: result.error.details[0].message.replace(/"/g, "") });
    }

    try {
      const newApp = new FinanceApp({
        name: result.value.name,
        category: result.value.category,
        price: result.value.price,
        description: result.value.description,
        color: categoryColors[result.value.category],
        img_name: req.file ? "images/" + req.file.filename : "images/default.svg",
        website: result.value.website || "",
      });

      const savedApp = await newApp.save();
      res.status(201).send({ success: true, message: `${savedApp.name} was added!`, app: savedApp });
    } catch (err) {
      if (req.file) fs.unlink(req.file.path, () => {});
      res.status(500).send({ success: false, message: "Could not save the app." });
    }
  });
});

//put request that edits an app in the database (a new icon is optional, otherwise the old one is kept)
app.put("/api/apps/:id", (req, res) => {
  upload.single("img")(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).send({ success: false, message: uploadErrorMessage(uploadError) });
    }

    const result = validateApp(req.body);

    if (result.error) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).send({ success: false, message: result.error.details[0].message.replace(/"/g, "") });
    }

    try {
      const appToEdit = mongoose.isValidObjectId(req.params.id) ? await FinanceApp.findById(req.params.id) : null;

      if (!appToEdit) {
        if (req.file) fs.unlink(req.file.path, () => {});
        return res.status(404).send({ success: false, message: "That app could not be found." });
      }

      const fieldsToUpdate = {
        name: result.value.name,
        category: result.value.category,
        price: result.value.price,
        description: result.value.description,
        color: categoryColors[result.value.category],
        website: result.value.website || "",
      };

      if (req.file) {
        fieldsToUpdate.img_name = "images/" + req.file.filename;
      }

      const updatedApp = await FinanceApp.findByIdAndUpdate(req.params.id, fieldsToUpdate, { returnDocument: "after" });

      if (req.file) removeUploadedIcon(appToEdit.img_name);

      res.status(200).send({ success: true, message: `${updatedApp.name} was updated!`, app: updatedApp });
    } catch (err) {
      if (req.file) fs.unlink(req.file.path, () => {});
      res.status(500).send({ success: false, message: "Could not update the app." });
    }
  });
});

//delete request that removes an app from the database
app.delete("/api/apps/:id", async (req, res) => {
  try {
    const deletedApp = mongoose.isValidObjectId(req.params.id) ? await FinanceApp.findByIdAndDelete(req.params.id) : null;

    if (!deletedApp) {
      return res.status(404).send({ success: false, message: "That app could not be found." });
    }

    removeUploadedIcon(deletedApp.img_name);
    res.status(200).send({ success: true, message: `${deletedApp.name} was deleted.`, app: deletedApp });
  } catch (err) {
    res.status(500).send({ success: false, message: "Could not delete the app." });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
