from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_openai import OpenAIEmbeddings, ChatOpenAI
from langchain_community.vectorstores import FAISS
from langchain_core.prompts import PromptTemplate
from langchain_huggingface import HuggingFaceEmbeddings
#from langchain_community.embeddings import HuggingFaceEmbeddings

from langchain_core.runnables import RunnableParallel, RunnablePassthrough, RunnableLambda
from langchain_core.output_parsers import StrOutputParser
import os
from dotenv import load_dotenv

load_dotenv()

def concat_docs(retrieved_docs):
  return "\n\n".join(doc.page_content for doc in retrieved_docs)

def build_rag_pipeline(text, query):
  #Text Splitting
  splitter  = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=100)
  chunks = splitter.create_documents([text])

  #Emebedding
  embeddings = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")

  #Storing
  vector_store = FAISS.from_documents(chunks, embeddings)

  #Retrieval
  retriever = vector_store.as_retriever(search_kwargs={"k": 3})
  #return retriever.invoke(query)

  #concated context and question
  first_chain = RunnableParallel({
    'context': retriever | RunnableLambda(concat_docs),
    'question':RunnablePassthrough()
  })

  #prompt for llm
  prompt = PromptTemplate(
    template="""
      You are a helpful assistant that answers questions based only on the transcript of a YouTube video.

      Use the following video transcript context to answer the question accurately and concisely. 
      If the answer is not in the context, say "I couldn't find that in the video."

      Context:
      ---------
      {context}
      ---------

      Question: {question}

      Answer:""",
    input_variables=["context", "question"]
  )


  #LLM
  llm = ChatOpenAI(
    openai_api_key=os.environ["OPENROUTER_API_KEY"],
    openai_api_base="https://openrouter.ai/api/v1",
    model_name="openrouter/cypher-alpha:free"
    #model_name="mistralai/mistral-7b-instruct:free"
  )
  
  #ouput format
  parser = StrOutputParser()

  output_chain = first_chain | prompt | llm | parser
  output = output_chain.invoke(query)

  return output
