const express = require("express");
const cors = require("cors");
const Joi = require("joi");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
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

//list of finance apps shown on the Resources page of the react site
const apps = [
  {
    _id: 1,
    name: "Mint",
    category: "Budgeting",
    price: "FREE",
    description: "Free all-in-one budgeting, spending tracking, and bill reminders. Syncs with your bank automatically.",
    color: "",
    img_name: "images/mint.svg",
    website: "https://mint.intuit.com",
  },
  {
    _id: 2,
    name: "YNAB",
    category: "Budgeting",
    price: "PAID",
    description: "\"You Need A Budget\" — proactive budgeting app with a great student discount. Highly reviewed.",
    color: "",
    img_name: "images/ynab.svg",
    website: "https://www.ynab.com",
  },
  {
    _id: 3,
    name: "Acorns",
    category: "Investing",
    price: "PAID",
    description: "Round up purchases and invest the spare change automatically. Great way to start investing with $0.",
    color: "gold",
    img_name: "images/acorns.svg",
    website: "https://www.acorns.com",
  },
  {
    _id: 4,
    name: "Ally Bank",
    category: "Savings",
    price: "FREE",
    description: "High-yield savings account with 4–5% APY. No minimums, no fees. Keep your emergency fund here.",
    color: "purple",
    img_name: "images/ally.svg",
    website: "https://www.ally.com",
  },
  {
    _id: 5,
    name: "Credit Karma",
    category: "Credit",
    price: "FREE",
    description: "Free credit score monitoring, alerts, and personalized tips. Check your score without hurting it.",
    color: "",
    img_name: "images/creditkarma.svg",
    website: "https://www.creditkarma.com",
  },
  {
    _id: 6,
    name: "Venmo / Cash App",
    category: "Transfers",
    price: "FREE",
    description: "Split bills, pay rent, and transfer money instantly. Use for splitting costs with roommates.",
    color: "gold",
    img_name: "images/venmo.svg",
    website: "https://venmo.com",
  },
  {
    _id: 7,
    name: "GasBuddy",
    category: "Transportation",
    price: "FREE",
    description: "Find the cheapest gas stations near you. Can save $0.20–0.50 per gallon.",
    color: "red",
    img_name: "images/gasbuddy.svg",
    website: "https://www.gasbuddy.com",
  },
  {
    _id: 8,
    name: "Goodbudget",
    category: "Budgeting",
    price: "FREE",
    description: "Digital envelope budgeting — allocate money to categories at the start of the month.",
    color: "",
    img_name: "images/goodbudget.svg",
    website: "https://goodbudget.com",
  },
];

app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});

//get request that sends the list of apps to the client
app.get("/api/apps", (req, res) => {
  res.json(apps);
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

//post request that adds a new app to the list
app.post("/api/apps", (req, res) => {
  upload.single("img")(req, res, (uploadError) => {
    if (uploadError) {
      const message = uploadError.code === "LIMIT_FILE_SIZE" ? "The icon must be smaller than 2MB." : uploadError.message;
      return res.status(400).send({ success: false, message });
    }

    const result = validateApp(req.body);

    if (result.error) {
      //remove the uploaded icon since the app was not added
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).send({ success: false, message: result.error.details[0].message.replace(/"/g, "") });
    }

    const newApp = {
      _id: Math.max(0, ...apps.map((item) => item._id)) + 1,
      name: result.value.name,
      category: result.value.category,
      price: result.value.price,
      description: result.value.description,
      color: categoryColors[result.value.category],
      img_name: req.file ? "images/" + req.file.filename : "images/default.svg",
      website: result.value.website || "",
    };

    apps.push(newApp);
    res.status(201).send({ success: true, message: `${newApp.name} was added!`, app: newApp });
  });
});

//deletes an icon that was uploaded through the form (the starting icons are never removed)
const removeUploadedIcon = (imgName) => {
  const fileName = path.basename(imgName);
  if (/^\d+\./.test(fileName)) {
    fs.unlink(path.join(__dirname, "public", "images", fileName), () => {});
  }
};

//put request that edits an app (a new icon is optional, otherwise the old one is kept)
app.put("/api/apps/:id", (req, res) => {
  upload.single("img")(req, res, (uploadError) => {
    if (uploadError) {
      const message = uploadError.code === "LIMIT_FILE_SIZE" ? "The icon must be smaller than 2MB." : uploadError.message;
      return res.status(400).send({ success: false, message });
    }

    const appToEdit = apps.find((item) => item._id === parseInt(req.params.id));

    if (!appToEdit) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(404).send({ success: false, message: "That app could not be found." });
    }

    const result = validateApp(req.body);

    if (result.error) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).send({ success: false, message: result.error.details[0].message.replace(/"/g, "") });
    }

    if (req.file) {
      removeUploadedIcon(appToEdit.img_name);
      appToEdit.img_name = "images/" + req.file.filename;
    }

    appToEdit.name = result.value.name;
    appToEdit.category = result.value.category;
    appToEdit.price = result.value.price;
    appToEdit.description = result.value.description;
    appToEdit.color = categoryColors[result.value.category];
    appToEdit.website = result.value.website || "";

    res.status(200).send({ success: true, message: `${appToEdit.name} was updated!`, app: appToEdit });
  });
});

//delete request that removes an app from the list
app.delete("/api/apps/:id", (req, res) => {
  const index = apps.findIndex((item) => item._id === parseInt(req.params.id));

  if (index === -1) {
    return res.status(404).send({ success: false, message: "That app could not be found." });
  }

  const [deletedApp] = apps.splice(index, 1);
  removeUploadedIcon(deletedApp.img_name);

  res.status(200).send({ success: true, message: `${deletedApp.name} was deleted.`, app: deletedApp });
});

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
