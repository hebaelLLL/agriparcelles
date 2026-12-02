import os, ee
from dotenv import load_dotenv
load_dotenv()
ee.Initialize(project=os.getenv("GEE_PROJECT"))
print("Images Sentinel-2 dans la collection :",
      ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").size().getInfo())